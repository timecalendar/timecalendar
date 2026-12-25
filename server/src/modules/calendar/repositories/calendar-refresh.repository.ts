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
import { Repository } from "typeorm"

/**
 * The newest successes of a host that are read to find other links. A busy host has
 * thousands a day, and a few different links are enough.
 */
const HOST_SAMPLE = 200

const linkColumns = (url: string) => {
  const link = url.trim()
  const parsed = URL.canParse(link) ? new URL(link) : undefined
  return {
    // A `webcal:` address keeps its capitals.
    host: parsed?.hostname.toLowerCase() ?? "",
    linkHash: createHash("sha256").update(link).digest("hex").slice(0, 32),
  }
}

@Injectable()
export class CalendarRefreshRepository {
  constructor(
    @InjectRepository(CalendarRefresh)
    private readonly repository: Repository<CalendarRefresh>,
  ) {}

  /** A success ends the series of failures. */
  async recordSuccess(calendarId: string, url: string): Promise<void> {
    await this.repository.upsert(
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
    )
  }

  /**
   * A calendar that nobody refreshed since the table exists can have failed for months,
   * and `calendar.lastUpdatedAt` was then the date of the last try. Its classes hold the
   * date they were read: both dates start from it.
   */
  async recordFailure(
    calendarId: string,
    url: string,
    failure: CalendarFetchClassification,
  ): Promise<void> {
    const now = new Date()
    const { host, linkHash } = linkColumns(url)
    const [{ workedAt, isNew }]: { workedAt: Date | null; isNew: boolean }[] =
      await this.repository.query(
        `INSERT INTO "calendar_refresh" AS r
           ("calendarId", "host", "linkHash", "workedAt", "failingSince",
            "failedDays", "lastFailedOn", "lastFailure")
         SELECT $1, $2, $3,
                (SELECT CASE WHEN "events"->0->>'exportedAt' ~ '^\\d{4}-\\d\\d-\\d\\dT\\d\\d:\\d\\d:\\d\\d(\\.\\d+)?Z$'
                             THEN ("events"->0->>'exportedAt')::timestamptz END
                 FROM "calendar_content" WHERE "calendarId" = $1),
                $4::timestamptz, 1, $5::date, $6
         ON CONFLICT ("calendarId") DO UPDATE SET
           "host" = excluded."host",
           "linkHash" = excluded."linkHash",
           "failingSince" = COALESCE(r."failingSince", excluded."failingSince"),
           "failedDays" = r."failedDays" +
             (r."lastFailedOn" IS DISTINCT FROM excluded."lastFailedOn")::int,
           "lastFailedOn" = excluded."lastFailedOn",
           "lastFailure" = excluded."lastFailure"
         RETURNING "workedAt", (xmax = 0) AS "isNew"`,
        [
          calendarId,
          host,
          linkHash,
          now.toISOString(),
          now.toISOString().slice(0, 10),
          failure,
        ],
      )
    if (isNew && workedAt)
      await this.repository.query(
        `UPDATE "calendar"
         SET "lastUpdatedAt" = LEAST("lastUpdatedAt", CAST($2 AS timestamp))
         WHERE "id" = $1`,
        [calendarId, workedAt],
      )
  }

  /** What is known of the calendars that fail for long enough, by calendar id. */
  async findEvidence(
    calendarIds: string[],
    now: Date,
  ): Promise<Map<string, RefreshEvidence>> {
    if (calendarIds.length === 0) return new Map()
    const rows: (RefreshEvidence & { calendarId: string })[] =
      await this.repository.query(
        `SELECT r."calendarId", r."failingSince", r."failedDays", r."lastFailure",
                r."workedAt",
                (SELECT count(DISTINCT newest."linkHash")::int
                 FROM (SELECT "linkHash" FROM "calendar_refresh"
                       WHERE "host" = r."host" AND "workedAt" > $3
                       ORDER BY "workedAt" DESC LIMIT ${HOST_SAMPLE}) newest
                 WHERE newest."linkHash" <> r."linkHash") AS "workingLinks",
                (SELECT max("workedAt") FROM "calendar_refresh"
                 WHERE "host" = r."host") AS "hostWorkedAt"
         FROM "calendar_refresh" r
         WHERE r."calendarId" = ANY($1::uuid[])
           AND r."failingSince" <= $2
           AND r."failedDays" >= $4`,
        [
          calendarIds,
          subDays(now, REFRESH_PROBLEM_RULE.failingDays),
          workingLinksSince(now),
          REFRESH_PROBLEM_RULE.failedDays,
        ],
      )
    return new Map(
      rows.map(({ calendarId, ...evidence }) => [calendarId, evidence]),
    )
  }
}
