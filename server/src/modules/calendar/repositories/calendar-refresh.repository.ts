import { Injectable } from "@nestjs/common"
import { InjectRepository } from "@nestjs/typeorm"
import { subDays } from "date-fns"
import {
  REFRESH_PROBLEM_RULE,
  RefreshEvidence,
  workingLinksSince,
} from "modules/calendar/helpers/refresh-problem"
import { CalendarRefresh } from "modules/calendar/models/calendar-refresh.entity"
import { CalendarFetchClassification } from "modules/fetch/models/calendar-fetch-failure"
import { createHash } from "node:crypto"
import { EntityManager, Repository } from "typeorm"

/**
 * The newest successes of a host that are read to find other links. A busy host has
 * thousands a day, and a few different links are enough. More are read only when these
 * are copies of the same links, and never all: this runs at every refresh.
 */
const HOST_SAMPLE = 200
const HOST_SAMPLE_OF_COPIES = 5_000

/** Under the time that `CalendarRefreshService` waits. */
const QUERY_TIME_LIMIT_MS = 1_500

const linkColumns = (url: string) => {
  const link = url.trim()
  const parsed = URL.canParse(link) ? new URL(link) : undefined
  return {
    // A `webcal:` address keeps its capitals.
    host: parsed?.hostname.toLowerCase() ?? "",
    linkHash: createHash("sha256").update(link).digest("hex").slice(0, 32),
  }
}

export interface RefreshedCalendar {
  id: string
  url: string
  /** The last success the calendar itself knows, as it was read for this refresh. */
  lastUpdatedAt?: Date
}

@Injectable()
export class CalendarRefreshRepository {
  constructor(
    @InjectRepository(CalendarRefresh)
    private readonly repository: Repository<CalendarRefresh>,
  ) {}

  /**
   * The database itself gives up in time. A query that only its caller gives up on keeps
   * its connection, and a locked table would then take them all.
   */
  private inTime<T>(work: (manager: EntityManager) => Promise<T>): Promise<T> {
    return this.repository.manager.transaction(async (manager) => {
      await manager.query(
        `SET LOCAL statement_timeout = ${QUERY_TIME_LIMIT_MS}`,
      )
      return work(manager)
    })
  }

  /** A success ends the series of failures. */
  async recordSuccess(calendarId: string, url: string): Promise<void> {
    await this.inTime((manager) =>
      manager.upsert(
        CalendarRefresh,
        {
          calendarId,
          ...linkColumns(url),
          workedAt: new Date(),
          failingSince: null,
          failedDays: 0,
          lastFailedOn: null,
          lastFailure: null,
        },
        ["calendarId"],
      ),
    )
  }

  /**
   * A calendar that nobody refreshed since the table exists can have failed for months,
   * and `calendar.lastUpdatedAt` was then the date of the last try. Its classes hold the
   * date they were read: `workedAt` starts from it. The calendar keeps its own date,
   * which installed apps read.
   *
   * A success that was not written here still counts, and ends the series: a server of
   * the version before does not know this table.
   */
  async recordFailure(
    { id: calendarId, url, lastUpdatedAt }: RefreshedCalendar,
    failure: CalendarFetchClassification,
  ): Promise<void> {
    const now = new Date()
    const { host, linkHash } = linkColumns(url)
    await this.inTime((manager) =>
      manager.query(
        `INSERT INTO "calendar_refresh" AS r
           ("calendarId", "host", "linkHash", "workedAt", "failingSince",
            "failedDays", "lastFailedOn", "lastFailure")
         SELECT $1, $2, $3,
                CASE WHEN EXISTS
                  (SELECT 1 FROM "calendar_refresh" WHERE "calendarId" = $1)
                THEN NULL ELSE
                (SELECT COALESCE(
                          "exportedAt",
                          CASE WHEN "events"->0->>'exportedAt' ~ '^\\d{4}-\\d\\d-\\d\\dT\\d\\d:\\d\\d:\\d\\d(\\.\\d+)?Z$'
                               THEN ("events"->0->>'exportedAt')::timestamptz END
                        )
                 FROM "calendar_content" WHERE "calendarId" = $1)
                END,
                $4::timestamptz, 1, $5::date, $6
         ON CONFLICT ("calendarId") DO UPDATE SET
           "host" = excluded."host",
           "linkHash" = excluded."linkHash",
           "workedAt" = CASE WHEN r."failingSince" < $7 THEN $7
                             WHEN r."failingSince" IS NULL THEN GREATEST(r."workedAt", $7)
                             ELSE r."workedAt" END,
           "failingSince" = CASE WHEN r."failingSince" < $7
                                 THEN excluded."failingSince"
                                 ELSE COALESCE(r."failingSince", excluded."failingSince") END,
           "failedDays" = CASE WHEN r."failingSince" < $7 THEN 1
                               ELSE r."failedDays" +
             (r."lastFailedOn" IS DISTINCT FROM excluded."lastFailedOn")::int END,
           "lastFailedOn" = excluded."lastFailedOn",
           "lastFailure" = excluded."lastFailure"`,
        [
          calendarId,
          host,
          linkHash,
          now.toISOString(),
          now.toISOString().slice(0, 10),
          failure,
          lastUpdatedAt?.toISOString() ?? null,
        ],
      ),
    )
  }

  /** What is known of the calendars that fail for long enough, by calendar id. */
  async findEvidence(
    calendarIds: string[],
    now: Date,
  ): Promise<Map<string, RefreshEvidence>> {
    if (calendarIds.length === 0) return new Map()
    const rows: (RefreshEvidence & {
      calendarId: string
      lastUpdatedAt: Date
    })[] = await this.inTime((manager) =>
      manager.query(
        `WITH failing AS MATERIALIZED (
           SELECT r."calendarId", r."host", r."linkHash", r."failingSince",
                  r."failedDays", r."lastFailure", r."workedAt", c."lastUpdatedAt"
           FROM "calendar_refresh" r
           JOIN "calendar" c ON c."id" = r."calendarId"
           WHERE r."calendarId" = ANY($1::uuid[])
             AND r."failingSince" <= $2
             AND r."failedDays" >= $4
         ),
         hosts AS MATERIALIZED (
           SELECT DISTINCT "host" FROM failing
         ),
         host_sample AS MATERIALIZED (
           SELECT h."host",
                  (SELECT max("workedAt") FROM "calendar_refresh"
                   WHERE "host" = h."host") AS "hostWorkedAt",
                  s."isFull", s."hashes"
           FROM hosts h
           CROSS JOIN LATERAL (
             SELECT count(*) = ${HOST_SAMPLE} AS "isFull",
                    COALESCE(array_agg(DISTINCT t."linkHash"), ARRAY[]::text[]) AS "hashes"
             FROM (SELECT "linkHash" FROM "calendar_refresh"
                   WHERE "host" = h."host" AND "workedAt" > $3
                   ORDER BY "host" ASC, "workedAt" DESC LIMIT ${HOST_SAMPLE}) t
           ) s
         ),
         host_stats AS MATERIALIZED (
           SELECT hs."host", hs."hostWorkedAt", hs."hashes" AS "hashes200",
                  CASE WHEN hs."isFull" AND cardinality(hs."hashes") <= $5 THEN
                    (SELECT COALESCE(array_agg(DISTINCT t."linkHash"), ARRAY[]::text[])
                     FROM (SELECT "linkHash" FROM "calendar_refresh"
                           WHERE "host" = hs."host" AND "workedAt" > $3
                           ORDER BY "host" ASC, "workedAt" DESC LIMIT ${HOST_SAMPLE_OF_COPIES}) t)
                  ELSE NULL END AS "hashes5000"
           FROM host_sample hs
         )
         SELECT f."calendarId", f."failingSince", f."failedDays", f."lastFailure",
                f."workedAt", f."lastUpdatedAt", hs."hostWorkedAt",
                CASE WHEN hs."hashes5000" IS NOT NULL
                          AND cardinality(array_remove(hs."hashes200", f."linkHash")) < $5 THEN
                  -- Never 0: a host with this many successes is not silent.
                  GREATEST(cardinality(array_remove(hs."hashes5000", f."linkHash")), 1)::int
                ELSE cardinality(array_remove(hs."hashes200", f."linkHash"))::int END AS "workingLinks"
         FROM failing f
         JOIN host_stats hs ON hs."host" = f."host"`,
        [
          calendarIds,
          subDays(now, REFRESH_PROBLEM_RULE.failingDays),
          workingLinksSince(now),
          REFRESH_PROBLEM_RULE.failedDays,
          REFRESH_PROBLEM_RULE.workingLinks,
        ],
      ),
    )
    const failing = rows.filter(
      ({ lastUpdatedAt, failingSince }) => lastUpdatedAt < failingSince,
    )
    return new Map(failing.map((row) => [row.calendarId, row]))
  }
}
