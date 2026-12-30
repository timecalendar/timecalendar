import { createHash, type Hash } from "node:crypto"
import { Injectable } from "@nestjs/common"
import { DEFAULT_COLOR } from "modules/calendar/helpers/calendar-event.helper"
import { CalendarHelper } from "modules/calendar/helpers/calendar.helper"
import { titleWithStatus } from "modules/calendar/helpers/title-with-status"
import { CalendarForPublic } from "modules/calendar/models/dto/calendar-for-public.dto"
import {
  CalendarStatus,
  CalendarStatusEnum,
} from "modules/calendar/models/dto/calendar-status.dto"
import { CalendarRefreshProblem } from "modules/calendar/models/dto/calendar-refresh-problem.dto"
import { CalendarWithContent } from "modules/calendar/models/dto/calendar-with-content.dto"
import {
  CalendarRepository,
  CalendarSyncMetadataRow,
} from "modules/calendar/repositories/calendar.repository"
import { CalendarRefreshService } from "modules/calendar/services/calendar-refresh.service"
import { CalendarEventCustomFields } from "modules/fetch/models/event.model"
import { ByteLruCache } from "modules/shared/cache/byte-lru-cache"
import { gzipFastAsync } from "modules/shared/http/accept-encoding"
import { slugify } from "modules/shared/utils/slugify"
import { EventSubject } from "modules/subject/models/event-subject.model"
import { CalendarSubjectRepository } from "modules/subject/repositories/calendar-subject.repository"

type CachedCalendarChunk = {
  fingerprint: string
  json: string
}

export type SerializedCalendarsPayload = {
  body: Buffer
  gzipped: boolean
}

const MAX_CALENDAR_CACHE_ENTRIES = 256
const MAX_CALENDAR_CACHE_BYTES = 24 * 1024 * 1024 // 24 MB hard ceiling
const MAX_BATCH_CACHE_ENTRIES = 256
const MAX_BATCH_CACHE_BYTES = 12 * 1024 * 1024 // 12 MB hard ceiling

/**
 * Conservative retained JS heap overhead per `ByteLruCache` entry (Map slot,
 * Entry wrapper, Buffer/object header) in addition to key and value bytes.
 */
const CACHE_ENTRY_OVERHEAD_BYTES = 256

const batchEntryByteSize = (key: string, body: Buffer): number =>
  body.byteLength +
  Buffer.byteLength(key, "utf8") * 2 +
  CACHE_ENTRY_OVERHEAD_BYTES

const calendarEntryByteSize = (
  key: string,
  fingerprint: string,
  json: string,
): number =>
  Buffer.byteLength(json, "utf8") +
  Buffer.byteLength(key, "utf8") * 2 +
  Buffer.byteLength(fingerprint, "utf8") * 2 +
  CACHE_ENTRY_OVERHEAD_BYTES

const updateHashField = (hash: Hash, value: string): void => {
  hash.update(`${Buffer.byteLength(value, "utf8")}:`)
  hash.update(value)
  hash.update("\0")
}

const buildCalendarFingerprint = (row: CalendarSyncMetadataRow): string =>
  JSON.stringify([
    row.token,
    row.name,
    row.schoolName ?? null,
    row.schoolId ?? null,
    row.schoolEntityName ?? null,
    row.lastUpdatedAt.getTime(),
    row.contentCtid ?? null,
    row.contentXmin ?? null,
    row.subjectCtid ?? null,
    row.subjectXmin ?? null,
  ])

const serializeCalendarWithRawEvents = (
  row: CalendarSyncMetadataRow,
  rawEvents: Record<string, unknown>[],
  subjects: EventSubject[],
  hasStatusInTitle: boolean,
  contentExportedAt?: Date | string | null,
): string => {
  const colorBySubjects = new Map<string, string>()
  for (let i = 0; i < subjects.length; i++) {
    colorBySubjects.set(subjects[i].name, subjects[i].color)
  }

  const exportedAtIso =
    contentExportedAt == null
      ? undefined
      : contentExportedAt instanceof Date
        ? contentExportedAt.toISOString()
        : new Date(contentExportedAt).toISOString()

  const colorByTitle = new Map<string, string>()
  const len = rawEvents.length

  // Mutate the freshly pg-parsed event objects in place instead of allocating
  // thousands of shallow clones solely to attach `color` and `groupColor`.
  for (let i = 0; i < len; i++) {
    const event = rawEvents[i]
    const title = (event.title as string) ?? ""
    let color = colorByTitle.get(title)
    if (color === undefined) {
      color = colorBySubjects.get(slugify(title)) || DEFAULT_COLOR
      colorByTitle.set(title, color)
    }
    event.color = color
    event.groupColor = DEFAULT_COLOR
    if (exportedAtIso !== undefined) {
      event.exportedAt = exportedAtIso
    }
    if (hasStatusInTitle) {
      event.title = titleWithStatus({
        title,
        fields: event.fields as CalendarEventCustomFields | null,
      })
    }
    // `JSON.stringify` leaves it out, without the cost of `delete`.
    event.source = undefined
  }

  const calendar: CalendarForPublic = {
    id: row.id,
    token: row.token,
    name: row.name,
    schoolName: row.schoolEntityName || row.schoolName,
    schoolId: row.schoolId ?? undefined,
    lastUpdatedAt: row.lastUpdatedAt,
    createdAt: row.createdAt,
  }

  return JSON.stringify({ calendar, events: rawEvents })
}

/** One status per distinct token, in the order of the request. */
const buildStatuses = (
  tokens: string[],
  found: CalendarSyncMetadataRow[],
  problems: ReadonlyMap<string, CalendarRefreshProblem>,
): CalendarStatus[] => {
  const idByToken = new Map(found.map((row) => [row.token, row.id]))
  return [...new Set(tokens)].map((token) => {
    const id = idByToken.get(token)
    if (id === undefined) return { token, status: CalendarStatusEnum.NOT_FOUND }
    return {
      token,
      status: CalendarStatusEnum.FOUND,
      problem: problems.get(id),
    }
  })
}

@Injectable()
export class CalendarService {
  private readonly calendarJsonCache = new ByteLruCache<
    string,
    CachedCalendarChunk
  >({
    maxEntries: MAX_CALENDAR_CACHE_ENTRIES,
    maxBytes: MAX_CALENDAR_CACHE_BYTES,
  })
  private readonly batchResponseCache = new ByteLruCache<string, Buffer>({
    maxEntries: MAX_BATCH_CACHE_ENTRIES,
    maxBytes: MAX_BATCH_CACHE_BYTES,
  })

  constructor(
    private readonly repository: CalendarRepository,
    private readonly calendarSubjectRepository: CalendarSubjectRepository,
    private readonly calendarHelper: CalendarHelper,
    private readonly calendarRefreshService: CalendarRefreshService,
  ) {}

  async findCalendarByToken(token: string): Promise<CalendarForPublic> {
    return this.repository.findPublicByToken(token)
  }

  async renameCalendar(
    token: string,
    name: string,
  ): Promise<CalendarForPublic> {
    return this.repository.renameByToken(token, name)
  }

  async findCalendarsForPublic(
    tokens: string[],
  ): Promise<CalendarWithContent[]> {
    if (tokens.length === 0) return []

    const calendarsWithContent =
      await this.repository.findByTokensWithContent(tokens)
    if (calendarsWithContent.length === 0) return []

    const subjects =
      await this.calendarSubjectRepository.findSubjectsByCalendarIds(
        calendarsWithContent.map((calendar) => calendar.id),
      )

    return calendarsWithContent.map((calendar) =>
      this.calendarHelper.withContentForPublic({
        calendar,
        subjects: subjects[calendar.id] ?? [],
      }),
    )
  }

  /**
   * High-throughput serialized read path of the two calendar sync routes. The
   * body is the bare array of `POST /calendars/sync`, or with `withStatuses`
   * the object of `POST /v1/calendars/sync`. Only the first one says in the
   * title that a class is cancelled: its app does not read `fields.canceled`.
   *
   * Uses live PostgreSQL `(ctid, xmin)` tuple versions from `metadataRows` to
   * serve strongly-consistent cached JSON + lazily async-gzipped payloads
   * under strict byte ceilings without transferring megabytes of unchanged
   * `CalendarContent` rows from PostgreSQL.
   */
  async findCalendarsForPublicSerialized(
    tokens: string[],
    options: {
      preloadedMetadata?: CalendarSyncMetadataRow[]
      wantsGzip?: boolean
      withStatuses?: boolean
    } = {},
  ): Promise<SerializedCalendarsPayload> {
    const wantsGzip = options.wantsGzip ?? false
    const found =
      options.preloadedMetadata ??
      (await this.repository.findMetadataForSync(tokens))

    const statuses = options.withStatuses
      ? JSON.stringify(
          buildStatuses(
            tokens,
            found,
            await this.calendarRefreshService.findProblems(
              found.map(({ id }) => id),
              {
                lastUpdatedAtById: new Map(
                  found.map(({ id, lastUpdatedAt }) => [id, lastUpdatedAt]),
                ),
                urlById: new Map(found.map(({ id, url }) => [id, url])),
              },
            ),
          ),
        )
      : undefined

    // A calendar whose classes were never saved: an answer without events would
    // clear the timetable on the device. The bare array has no other way to say
    // that the calendar exists, so it keeps sending it empty.
    const metadata = options.withStatuses
      ? found.filter((row) => row.contentCtid !== null)
      : found

    const hasStatusInTitle = !options.withStatuses

    if (metadata.length === 0) {
      return this.getOrBuildBatch([], [], statuses, wantsGzip, hasStatusInTitle)
    }

    const fingerprints = new Array<string>(metadata.length)
    const rowFingerprints = new Array<string>(metadata.length)
    for (let i = 0; i < metadata.length; i++) {
      const row = metadata[i]
      const fp = buildCalendarFingerprint(row)
      rowFingerprints[i] = fp
      fingerprints[i] = `${row.id}:${fp}`
    }

    const batchKey = this.buildBatchCacheKey(
      fingerprints,
      statuses,
      wantsGzip,
      hasStatusInTitle,
    )
    const cachedBatch = this.batchResponseCache.get(batchKey)
    if (cachedBatch) {
      return { body: cachedBatch, gzipped: wantsGzip }
    }

    const cacheKeyOf = (id: string) => (hasStatusInTitle ? `${id}:v3` : id)

    // Capture cache-hit strings eagerly BEFORE any await so concurrent LRU
    // evictions during DB I/O can never cause a missing entry.
    const chunks = new Array<string>(metadata.length)
    const missedIds: string[] = []
    const missedIndices: number[] = []

    for (let i = 0; i < metadata.length; i++) {
      const row = metadata[i]
      const fp = rowFingerprints[i]
      const cached = this.calendarJsonCache.get(cacheKeyOf(row.id))
      if (cached && cached.fingerprint === fp) {
        chunks[i] = cached.json
      } else {
        missedIds.push(row.id)
        missedIndices.push(i)
      }
    }

    if (missedIds.length > 0) {
      const rawRows =
        await this.repository.findRawContentAndSubjectsByIds(missedIds)
      const byId = new Map(rawRows.map((r) => [r.calendarId, r]))

      // A calendar deleted since the metadata was read has lost its content
      // row. Leave it out: an answer without events would clear the timetable
      // on the device.
      const stillThere = metadata.filter(
        (row, i) =>
          chunks[i] !== undefined ||
          row.contentCtid === null ||
          byId.has(row.id),
      )
      if (stillThere.length < metadata.length) {
        const kept = new Set(stillThere.map(({ id }) => id))
        const missing = metadata.flatMap(({ id }) => (kept.has(id) ? [] : [id]))
        if ((await this.repository.findByIds(missing)).length > 0) {
          throw new Error("A calendar lost its classes while it was read")
        }
        return this.findCalendarsForPublicSerialized(tokens, {
          ...options,
          preloadedMetadata: found.filter(({ id }) => !missing.includes(id)),
        })
      }

      for (let m = 0; m < missedIndices.length; m++) {
        const idx = missedIndices[m]
        const row = metadata[idx]
        const raw = byId.get(row.id)
        const json = serializeCalendarWithRawEvents(
          row,
          raw?.events ?? [],
          raw?.subjects ?? [],
          hasStatusInTitle,
          raw?.contentExportedAt,
        )
        chunks[idx] = json
        const calendarKey = cacheKeyOf(row.id)
        const fingerprint = rowFingerprints[idx]
        this.calendarJsonCache.set(
          calendarKey,
          { fingerprint, json },
          calendarEntryByteSize(calendarKey, fingerprint, json),
        )
      }
    }

    return this.getOrBuildBatch(
      fingerprints,
      chunks,
      statuses,
      wantsGzip,
      hasStatusInTitle,
      batchKey,
    )
  }

  private buildBatchCacheKey(
    fingerprints: readonly string[],
    statuses: string | undefined,
    wantsGzip: boolean,
    hasStatusInTitle: boolean,
  ): string {
    const hash = createHash("sha256")
    hash.update(hasStatusInTitle ? "v3\0" : "v1\0")
    hash.update(wantsGzip ? "gz\0" : "raw\0")
    hash.update(`${fingerprints.length}\0`)
    for (let i = 0; i < fingerprints.length; i++) {
      updateHashField(hash, fingerprints[i])
    }
    if (statuses !== undefined) {
      hash.update("1\0")
      updateHashField(hash, statuses)
    } else {
      hash.update("0\0")
    }
    return hash.digest("hex")
  }

  private async getOrBuildBatch(
    fingerprints: readonly string[],
    chunks: string[],
    statuses: string | undefined,
    wantsGzip: boolean,
    hasStatusInTitle: boolean,
    precomputedKey?: string,
  ): Promise<SerializedCalendarsPayload> {
    const encodingKey =
      precomputedKey ??
      this.buildBatchCacheKey(
        fingerprints,
        statuses,
        wantsGzip,
        hasStatusInTitle,
      )
    const cached = this.batchResponseCache.get(encodingKey)
    if (cached) {
      return { body: cached, gzipped: wantsGzip }
    }

    const existingRaw = wantsGzip
      ? this.batchResponseCache.get(
          this.buildBatchCacheKey(
            fingerprints,
            statuses,
            false,
            hasStatusInTitle,
          ),
        )
      : undefined
    const jsonBuffer =
      existingRaw ??
      Buffer.from(
        statuses === undefined
          ? `[${chunks.join(",")}]`
          : `{"calendars":[${chunks.join(",")}],"statuses":${statuses}}`,
        "utf8",
      )

    if (!wantsGzip) {
      this.batchResponseCache.set(
        encodingKey,
        jsonBuffer,
        batchEntryByteSize(encodingKey, jsonBuffer),
      )
      return { body: jsonBuffer, gzipped: false }
    }

    // Store only the compact gzip buffer when the caller accepts gzip so large
    // batches (e.g. >12 MB raw JSON / ~685 KB gzip) fit cleanly under the
    // byte ceiling without retaining the uncompressed payload alongside it.
    const gzipBuffer = await gzipFastAsync(jsonBuffer)
    this.batchResponseCache.set(
      encodingKey,
      gzipBuffer,
      batchEntryByteSize(encodingKey, gzipBuffer),
    )
    return { body: gzipBuffer, gzipped: true }
  }
}
