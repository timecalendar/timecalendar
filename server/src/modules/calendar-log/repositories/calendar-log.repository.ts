import { Injectable } from "@nestjs/common"
import { InjectRepository } from "@nestjs/typeorm"
import { DeepPartial, Repository } from "typeorm"
import {
  CalendarLogCursor,
  isFragmentResumeCursor,
} from "modules/calendar-log/models/calendar-log-cursor"
import { CalendarChange } from "modules/calendar-log/models/calendar-change"
import { CalendarLog } from "modules/calendar-log/models/calendar-log.entity"
import { Calendar } from "modules/calendar/models/calendar.entity"
import {
  fusedCalendarLogPageMetaSql,
  fusedUnreadCountSql,
} from "modules/calendar-log/repositories/activity-search.queries"
import { ByteLruCache } from "modules/shared/cache/byte-lru-cache"

/**
 * One page row: the hydrated entity plus the database's own full-precision
 * `createdAt` rendering. The text is what the cursor is built from — a JS
 * `Date` only holds milliseconds and would silently drop rows (see design D3).
 */
export interface CalendarLogPageRow {
  log: CalendarLog
  createdAtText: string
}

export interface SearchPageParams {
  tokens: string[]
  /** Snapshot watermark as Postgres timestamp text. */
  asOfText: string
  cursor: CalendarLogCursor | null
  /** Exact number of rows to fetch; the caller asks for one extra. */
  limit: number
}

export interface CountSinceParams {
  tokens: string[]
  unreadSince: Date
  /** Snapshot watermark as Postgres timestamp text. */
  asOfText: string
}

interface RawCalendarLogMetaRow {
  id: string
  calendarId: string
  calendarName: string
  createdAt: Date
  updatedAt: Date
  createdAtText: string
}

interface RawLegacyCalendarLogMetaRow {
  id: string
  calendarId: string
  calendarToken: string
  calendarName: string
  createdAt: Date
  updatedAt: Date
  createdAtText: string
}

const MAX_IMMUTABLE_CHANGE_CACHE_ENTRIES = 1_024
const MAX_IMMUTABLE_CHANGE_CACHE_BYTES = 12 * 1024 * 1024

@Injectable()
export class CalendarLogRepository {
  /**
   * Byte-bounded, strongly consistent LRU cache for immutable
   * `calendar_log.calendarChange` blobs, keyed by `${id}:${createdAtText}`.
   * Rows in `calendar_log` are append-only and never updated in place.
   */
  private readonly changeCache = new ByteLruCache<string, CalendarChange>({
    maxEntries: MAX_IMMUTABLE_CHANGE_CACHE_ENTRIES,
    maxBytes: MAX_IMMUTABLE_CHANGE_CACHE_BYTES,
  })

  constructor(
    @InjectRepository(CalendarLog)
    private readonly repository: Repository<CalendarLog>,
  ) {}

  save(calendarLog: DeepPartial<CalendarLog>) {
    return this.repository.save(calendarLog)
  }

  findByCalendarId(calendarId: string) {
    return this.repository.find({
      relations: { calendar: true },
      where: { calendar: { id: calendarId } },
      order: { createdAt: "DESC" },
    })
  }

  async findByCalendarTokens(tokens: string[]): Promise<CalendarLog[]> {
    if (tokens.length === 0) return []
    const rows: RawLegacyCalendarLogMetaRow[] = await this.repository.query(
      `SELECT cl."id", cl."calendarId", cl."createdAt", cl."updatedAt",
              cl."createdAt"::text AS "createdAtText",
              c."token" AS "calendarToken", c."name" AS "calendarName"
       FROM "calendar" c
       JOIN "calendar_log" cl ON cl."calendarId" = c."id"
       WHERE c."token" = ANY($1::text[])
         AND c."deletedAt" IS NULL
       ORDER BY cl."createdAt" DESC`,
      [tokens],
    )
    const changes = await this.resolveImmutableChanges(rows)
    const out = new Array<CalendarLog>(rows.length)
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i]
      out[i] = {
        id: row.id,
        calendar: {
          id: row.calendarId,
          token: row.calendarToken,
          name: row.calendarName,
        } as Calendar,
        calendarChange: changes[i],
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
      }
    }
    return out
  }

  /**
   * Captures the pagination snapshot from the *database* clock, in both forms
   * one round trip yields: the `Date` goes on the wire, the text goes in the
   * cursor at full microsecond precision.
   *
   * The `::timestamp` cast matches how `createdAt` is stored, so the two are
   * directly comparable. This relies on the DB session and the Node process
   * sharing a timezone — both run UTC (the container's Postgres reports
   * `TimeZone = Etc/UTC`, and jest's global-setup pins `process.env.TZ`). The
   * shipped prune job already depends on the same invariant.
   */
  async getSnapshotTime(): Promise<{ asOf: Date; asOfText: string }> {
    const [row]: { asOf: Date; asOfText: string }[] =
      await this.repository.query(
        `SELECT now()::timestamp AS "asOf", (now()::timestamp)::text AS "asOfText"`,
      )
    return row
  }

  /**
   * One page of the snapshot-bound keyset scan, newest first. The shared SQL
   * gathers a bounded branch per resolved calendar and merges those branches,
   * preventing PostgreSQL from walking the global createdAt index when a large
   * calendar cohort has no logs.
   */
  async searchPage({
    tokens,
    asOfText,
    cursor,
    limit,
  }: SearchPageParams): Promise<CalendarLogPageRow[]> {
    if (tokens.length === 0) return []

    const parameters = cursor
      ? [tokens, asOfText, cursor.createdAtText, cursor.id, limit]
      : [tokens, asOfText, limit]
    const rows = await this.repository.query<RawCalendarLogMetaRow[]>(
      fusedCalendarLogPageMetaSql(
        Boolean(cursor),
        isFragmentResumeCursor(cursor),
      ),
      parameters,
    )
    if (rows.length === 0) return []

    const changes = await this.resolveImmutableChanges(rows)
    const out = new Array<CalendarLogPageRow>(rows.length)
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i]
      out[i] = {
        log: Object.assign(new CalendarLog(), {
          id: row.id,
          calendar: {
            id: row.calendarId,
            name: row.calendarName,
          } as Calendar,
          calendarChange: changes[i],
          createdAt: row.createdAt,
          updatedAt: row.updatedAt,
        }),
        createdAtText: row.createdAtText,
      }
    }
    return out
  }

  private async resolveImmutableChanges(
    rows: Array<{ id: string; createdAtText: string }>,
  ): Promise<CalendarChange[]> {
    const len = rows.length
    const result = new Array<CalendarChange>(len)
    const missedIds: string[] = []
    const missedIndices: number[] = []
    const missedKeys: string[] = []

    for (let i = 0; i < len; i++) {
      const key = `${rows[i].id}:${rows[i].createdAtText}`
      const cached = this.changeCache.get(key)
      if (cached !== undefined) {
        result[i] = cached
      } else {
        missedIds.push(rows[i].id)
        missedIndices.push(i)
        missedKeys.push(key)
      }
    }

    if (missedIds.length > 0) {
      // Skip populating the shared v1 cache when a single unbounded legacy
      // request fetches more entries than the cache can hold, preventing one
      // huge scan from wiping hot v1 pages.
      const shouldCache = missedIds.length <= MAX_IMMUTABLE_CHANGE_CACHE_ENTRIES
      const fetched: {
        id: string
        calendarChange: CalendarChange
        bytes?: number
      }[] = await this.repository.query(
        shouldCache
          ? `SELECT "id", "calendarChange",
                    COALESCE(octet_length("calendarChange"::text), 64)::int AS "bytes"
             FROM "calendar_log"
             WHERE "id" = ANY($1::uuid[])`
          : `SELECT "id", "calendarChange"
             FROM "calendar_log"
             WHERE "id" = ANY($1::uuid[])`,
        [missedIds],
      )
      const byId = new Map<
        string,
        { calendarChange: CalendarChange; bytes?: number }
      >()
      for (let i = 0; i < fetched.length; i++) {
        byId.set(fetched[i].id, fetched[i])
      }
      for (let i = 0; i < missedIndices.length; i++) {
        const entry = byId.get(missedIds[i])
        const change = entry?.calendarChange ?? {
          oldItems: [],
          newItems: [],
          changedItems: [],
        }
        result[missedIndices[i]] = change
        if (shouldCache) {
          // Estimate V8 heap footprint as 2x serialized JSON bytes.
          const estimatedBytes = Math.max(64, Number(entry?.bytes ?? 64)) * 2
          this.changeCache.set(missedKeys[i], change, estimatedBytes)
        }
      }
    }

    return result
  }

  /**
   * Exact unread count for the first page, mirroring `searchPage`'s token and
   * soft-delete predicates. `unreadSince` is bound as a `Date` — the convention
   * `pruneOlderThan` already uses against this column.
   *
   * Deliberately a plain `COUNT(*)` rather than TypeORM's `getCount()`, which
   * emits `COUNT(DISTINCT cl.id)`. `calendar_log.calendarId` is many-to-one, so
   * the join cannot duplicate a log and the DISTINCT is redundant — but it is
   * not free: it forces a sort that spills to a temp file and pushes the
   * planner onto a sequential scan of `calendar_log`. Measured on an 800k-row
   * fixture, 100 calendars at a one-year watermark: `COUNT(DISTINCT)` p95
   * 197.5 ms with a Parallel Seq Scan, `COUNT(*)` p95 24.6 ms with none, and
   * both return the identical count.
   */
  async countSince({
    tokens,
    unreadSince,
    asOfText,
  }: CountSinceParams): Promise<number> {
    if (tokens.length === 0) return 0

    const [result] = await this.repository.query<{ unreadCount: number }[]>(
      fusedUnreadCountSql,
      [tokens, unreadSince, asOfText],
    )

    return Number(result?.unreadCount ?? 0)
  }

  // Bounded batches keep each DELETE's lock footprint and WAL burst small.
  async pruneOlderThan(cutoff: Date, batchSize: number): Promise<number> {
    let total = 0
    let deleted: number
    do {
      // postgres driver returns [rows, rowCount] for DELETE … RETURNING
      const [rows]: [{ id: string }[], number] = await this.repository.query(
        `DELETE FROM "calendar_log" WHERE "id" IN (
           SELECT "id" FROM "calendar_log" WHERE "createdAt" < $1 LIMIT $2
         ) RETURNING "id"`,
        [cutoff, batchSize],
      )
      deleted = rows.length
      total += deleted
    } while (deleted === batchSize)
    return total
  }
}
