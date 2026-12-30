import { Injectable } from "@nestjs/common"
import { InjectRepository } from "@nestjs/typeorm"
import {
  DeepPartial,
  EntityNotFoundError,
  In,
  LessThan,
  MoreThan,
  Repository,
} from "typeorm"
import { CalendarCustomData } from "modules/calendar-sync/models/calendar-custom-data"
import { CalendarEvent } from "modules/calendar/models/calendar-event.model"
import { Calendar } from "modules/calendar/models/calendar.entity"
import { CalendarForPublic } from "modules/calendar/models/dto/calendar-for-public.dto"
import { EventSubject } from "modules/subject/models/event-subject.model"

export type CreateInitialCalendarParams = {
  token: string
  name: string
  schoolName: string | null
  url: string
  customData: CalendarCustomData | null
  schoolId: string | null
  syncPlannedAt: Date | null
  lastAccessedAt: Date | null
  events: CalendarEvent[]
  subjects: EventSubject[]
  minSyncIntervalMinutes: number
}

type FindDueForSyncParams = {
  syncPlannedBefore: Date
  filterByTokens?: string[]
}

type FindDueCalendarIdsParams = {
  syncPlannedBefore: Date
  lastAccessedAtAfter: Date
}

export type CalendarSyncMetadataRow = {
  id: string
  token: string
  name: string
  url: string
  schoolName: string | null
  schoolId: string | null
  schoolCode: string | null
  schoolEntityName: string | null
  lastUpdatedAt: Date
  syncPlannedAt: Date
  lastAccessedAt: Date | null
  createdAt: Date
  updatedAt: Date
  calCtid: string
  contentCtid: string | null
  contentXmin: string | null
  subjectCtid: string | null
  subjectXmin: string | null
}

export type CalendarRawContentAndSubjectsRow = {
  calendarId: string
  events: Record<string, unknown>[] | null
  contentExportedAt?: Date | string | null
  subjects: EventSubject[] | null
}

@Injectable()
export class CalendarRepository {
  constructor(
    @InjectRepository(Calendar)
    private readonly repository: Repository<Calendar>,
  ) {}

  async findOne(calendarId: string) {
    const calendar = await this.findOneOrNull(calendarId)
    if (!calendar) throw new EntityNotFoundError(Calendar, { id: calendarId })
    return calendar
  }

  findOneOrNull(calendarId: string) {
    return this.repository.findOne({
      relations: { school: true, content: true },
      where: { id: calendarId },
    })
  }

  /** Lean lookup for background sync workers: skips loading CalendarContent. */
  findOneForSync(calendarId: string) {
    return this.repository.findOne({
      relations: { school: true },
      where: { id: calendarId },
    })
  }

  // IDs-only projection: the fan-out cron runs against the full calendar table
  // every 5 minutes and must not hydrate content relations (design D2).
  async findDueCalendarIds({
    syncPlannedBefore,
    lastAccessedAtAfter,
  }: FindDueCalendarIdsParams): Promise<string[]> {
    const calendars = await this.repository.find({
      select: { id: true },
      where: {
        syncPlannedAt: LessThan(syncPlannedBefore),
        lastAccessedAt: MoreThan(lastAccessedAtAfter),
      },
      order: { syncPlannedAt: "ASC" },
    })
    return calendars.map(({ id }) => id)
  }

  findOneByToken(token: string) {
    return this.repository.findOneOrFail({
      relations: { school: true },
      where: { token },
    })
  }

  /**
   * Single lean raw SQL projection for `GET /calendars/by-token/:token`.
   * Avoids hydrating full `Calendar` and `School` entities.
   */
  async findPublicByToken(token: string): Promise<CalendarForPublic> {
    const rows: Array<{
      id: string
      token: string
      name: string
      schoolName: string | null
      schoolEntityName: string | null
      schoolId: string | null
      lastUpdatedAt: Date
      createdAt: Date
    }> = await this.repository.query(
      `SELECT c."id", c."token", c."name", c."schoolName",
              s."name" AS "schoolEntityName", c."schoolId",
              c."lastUpdatedAt", c."createdAt"
       FROM "calendar" c
       LEFT JOIN "school" s ON s."id" = c."schoolId" AND s."deletedAt" IS NULL
       WHERE c."token" = $1 AND c."deletedAt" IS NULL
       LIMIT 1`,
      [token],
    )
    if (rows.length === 0) {
      throw new EntityNotFoundError(Calendar, { token })
    }
    const row = rows[0]
    return {
      id: row.id,
      token: row.token,
      name: row.name,
      schoolName: row.schoolEntityName || row.schoolName,
      schoolId: row.schoolId ?? undefined,
      lastUpdatedAt: row.lastUpdatedAt,
      createdAt: row.createdAt,
    }
  }

  /**
   * Single atomic round-trip rename + public projection for `PATCH /v1/calendars/:token`.
   */
  async renameByToken(token: string, name: string): Promise<CalendarForPublic> {
    const rows: Array<{
      id: string
      token: string
      name: string
      schoolName: string | null
      schoolEntityName: string | null
      schoolId: string | null
      lastUpdatedAt: Date
      createdAt: Date
    }> = await this.repository.query(
      `WITH updated AS (
         UPDATE "calendar"
         SET "name" = $1, "updatedAt" = now()
         WHERE "token" = $2 AND "deletedAt" IS NULL
         RETURNING "id", "token", "name", "schoolName", "schoolId", "lastUpdatedAt", "createdAt"
       )
       SELECT u."id", u."token", u."name", u."schoolName",
              s."name" AS "schoolEntityName", u."schoolId",
              u."lastUpdatedAt", u."createdAt"
       FROM updated u
       LEFT JOIN "school" s ON s."id" = u."schoolId" AND s."deletedAt" IS NULL`,
      [name, token],
    )
    if (rows.length === 0) {
      throw new EntityNotFoundError(Calendar, { token })
    }
    const row = rows[0]
    return {
      id: row.id,
      token: row.token,
      name: row.name,
      schoolName: row.schoolEntityName || row.schoolName,
      schoolId: row.schoolId ?? undefined,
      lastUpdatedAt: row.lastUpdatedAt,
      createdAt: row.createdAt,
    }
  }

  /**
   * Lean IDs-only lookup used to validate calendar references (e.g. notification
   * subscriptions). Never loads `school` or `content` JSON blobs.
   */
  async findByIds(calendarIds: string[]): Promise<Calendar[]> {
    if (calendarIds.length === 0) {
      return []
    }
    const rows: { id: string }[] = await this.repository.query(
      `SELECT "id"
       FROM "calendar"
       WHERE "id" = ANY($1::uuid[])
         AND "deletedAt" IS NULL`,
      [calendarIds],
    )
    return rows.map((row) => Object.assign(new Calendar(), { id: row.id }))
  }

  update(calendarId: string, calendar: Partial<Calendar>) {
    return this.repository.update({ id: calendarId }, calendar)
  }

  /**
   * Atomically reserves one due calendar before upstream I/O. The same claim
   * timestamp drives both the comparison and the new plan in one statement.
   */
  async claimSyncIfDue(
    calendarId: string,
    minSyncIntervalMinutes: number,
  ): Promise<boolean> {
    const claimTime = new Date()
    const result = await this.repository
      .createQueryBuilder()
      .update(Calendar)
      .set({
        syncPlannedAt: () =>
          "CAST(:claimTime AS timestamp) + make_interval(mins => :minSyncIntervalMinutes)",
      })
      .where(`"id" = :calendarId`, { calendarId })
      .andWhere(`"syncPlannedAt" <= CAST(:claimTime AS timestamp)`)
      .setParameter("claimTime", claimTime)
      .setParameter("minSyncIntervalMinutes", minSyncIntervalMinutes)
      .execute()

    return result.affected === 1
  }

  /**
   * Records a sync attempt without ever shortening its existing reservation.
   * `lastUpdatedAt` is what the apps show as the date of the classes, so only an
   * attempt that brought them moves it.
   */
  recordSyncAttempt(
    calendarId: string,
    minSyncIntervalMinutes: number,
    { succeeded }: { succeeded: boolean },
  ) {
    const attemptTime = new Date()
    return this.repository
      .createQueryBuilder()
      .update(Calendar)
      .set({
        ...(succeeded && {
          lastUpdatedAt: () => "CAST(:attemptTime AS timestamp)",
        }),
        syncPlannedAt: () =>
          'GREATEST("syncPlannedAt", CAST(:attemptTime AS timestamp) + make_interval(mins => :minSyncIntervalMinutes))',
      })
      .where(`"id" = :calendarId`, { calendarId })
      .setParameter("attemptTime", attemptTime)
      .setParameter("minSyncIntervalMinutes", minSyncIntervalMinutes)
      .execute()
  }

  restoreSyncPlan(calendarId: string, syncPlannedAt: Date) {
    return this.repository.update({ id: calendarId }, { syncPlannedAt })
  }

  save(calendar: DeepPartial<Calendar>) {
    return this.repository.save(calendar)
  }

  /**
   * Inserts a brand-new calendar together with its initial content and
   * subjects in one atomic PostgreSQL writable CTE.
   *
   * Refresh tracking is intentionally written best-effort AFTER this commit
   * via `CalendarRefreshService.recordSuccess`, so a locked or failing
   * `calendar_refresh` table can never roll back calendar creation.
   */
  async createInitialCalendar(
    params: CreateInitialCalendarParams,
  ): Promise<string> {
    const attemptTime = new Date()
    const rows: { id: string }[] = await this.repository.query(
      `WITH new_cal AS (
         INSERT INTO "calendar" (
           "token",
           "name",
           "schoolName",
           "url",
           "customData",
           "schoolId",
           "lastUpdatedAt",
           "syncPlannedAt",
           "lastAccessedAt"
         )
         VALUES (
           $1,
           $2,
           $3,
           $4,
           $5::json,
           $6::uuid,
           CAST($7 AS timestamp),
           GREATEST(
             COALESCE(CAST($8 AS timestamp), CAST($7 AS timestamp)),
             CAST($7 AS timestamp) + make_interval(mins => $9)
           ),
           CAST($10 AS timestamp)
         )
         RETURNING "id"
       ),
       ins_content AS (
         INSERT INTO "calendar_content" ("calendarId", "events")
         SELECT nc."id", $11::json
         FROM new_cal nc
       ),
       ins_subject AS (
         INSERT INTO "calendar_subject" ("calendarId", "subjects")
         SELECT nc."id", $12::json
         FROM new_cal nc
         WHERE $13::boolean
       )
       SELECT "id" FROM new_cal`,
      [
        params.token,
        params.name,
        params.schoolName,
        params.url,
        params.customData === null ? null : JSON.stringify(params.customData),
        params.schoolId,
        attemptTime,
        params.syncPlannedAt,
        params.minSyncIntervalMinutes,
        params.lastAccessedAt,
        JSON.stringify(params.events),
        JSON.stringify(params.subjects),
        params.subjects.length > 0,
      ],
    )
    return rows[0].id
  }

  findDueForSync({ syncPlannedBefore, filterByTokens }: FindDueForSyncParams) {
    return this.repository.find({
      relations: { school: true },
      where: {
        syncPlannedAt: LessThan(syncPlannedBefore),
        ...(filterByTokens && { token: In(filterByTokens) }),
      },
      order: { syncPlannedAt: "ASC" },
    })
  }

  findByTokensWithContent(tokens: string[]) {
    if (tokens.length === 0) return Promise.resolve([])
    return this.repository.find({
      relations: { school: true, content: true },
      where: { token: In(tokens) },
      order: { createdAt: "DESC" },
    })
  }

  /**
   * Single lightweight metadata query for `POST /calendars/sync`.
   * Reads physical tuple IDs (`ctid`) of `calendar`, `calendar_content`, and
   * `calendar_subject` WITHOUT detoasting or transferring megabytes of `events`
   * JSON over the wire. Any write to any of those rows produces a new `ctid`,
   * guaranteeing strong cache coherence.
   */
  async findMetadataForSync(
    tokens: string[],
  ): Promise<CalendarSyncMetadataRow[]> {
    if (tokens.length === 0) return []
    return this.repository.query(
      `SELECT c."id", c."token", c."name", c."url", c."schoolName",
              c."schoolId", s."code" AS "schoolCode", s."name" AS "schoolEntityName",
              c."lastUpdatedAt", c."syncPlannedAt", c."lastAccessedAt", c."createdAt", c."updatedAt",
              c.ctid::text AS "calCtid",
              cc.ctid::text AS "contentCtid",
              cc.xmin::text AS "contentXmin",
              cs.ctid::text AS "subjectCtid",
              cs.xmin::text AS "subjectXmin"
       FROM "calendar" c
       LEFT JOIN "school" s ON s."id" = c."schoolId" AND s."deletedAt" IS NULL
       LEFT JOIN "calendar_content" cc ON cc."calendarId" = c."id"
       LEFT JOIN "calendar_subject" cs ON cs."calendarId" = c."id" AND cs."deletedAt" IS NULL
       WHERE c."token" = ANY($1::text[])
         AND c."deletedAt" IS NULL
       ORDER BY c."createdAt" DESC`,
      [tokens],
    )
  }

  /**
   * Lightweight version token for a calendar's persisted content and subjects
   * rows (reads PostgreSQL tuple IDs without detoasting `events` JSON).
   * Returns `null` when the calendar has no usable stored events.
   */
  async findPersistedContentVersion(
    calendarId: string,
  ): Promise<string | null> {
    const rows: Array<{
      contentCtid: string
      contentXmin: string
      subjectCtid: string | null
      subjectXmin: string | null
    }> = await this.repository.query(
      `SELECT cc.ctid::text AS "contentCtid",
              cc.xmin::text AS "contentXmin",
              cs.ctid::text AS "subjectCtid",
              cs.xmin::text AS "subjectXmin"
       FROM "calendar_content" cc
       LEFT JOIN "calendar_subject" cs
         ON cs."calendarId" = cc."calendarId" AND cs."deletedAt" IS NULL
       WHERE cc."calendarId" = $1
         AND cc."events" IS NOT NULL
         AND CASE
               WHEN pg_column_size(cc."events") <= 64
                 THEN json_typeof(cc."events") = 'array'
                   AND json_array_length(cc."events") > 0
               ELSE true
             END
       LIMIT 1`,
      [calendarId],
    )
    if (rows.length === 0) return null
    const row = rows[0]
    return `${row.contentCtid}:${row.contentXmin}|${row.subjectCtid ?? ""}:${row.subjectXmin ?? ""}`
  }

  /**
   * Fetches raw un-hydrated JSON events + subjects for cache-missed calendar IDs
   * in a single query.
   */
  async findRawContentAndSubjectsByIds(
    calendarIds: string[],
  ): Promise<CalendarRawContentAndSubjectsRow[]> {
    if (calendarIds.length === 0) return []
    return this.repository.query(
      `SELECT cc."calendarId", cc."events", cc."exportedAt" AS "contentExportedAt", cs."subjects"
       FROM "calendar_content" cc
       LEFT JOIN "calendar_subject" cs
         ON cs."calendarId" = cc."calendarId" AND cs."deletedAt" IS NULL
       WHERE cc."calendarId" = ANY($1::uuid[])`,
      [calendarIds],
    )
  }

  setCalendarsLastAccessedAt(tokens: string[], lastAccessedAt: Date) {
    if (tokens.length === 0) return Promise.resolve()
    return this.repository.query(
      `UPDATE "calendar"
       SET "lastAccessedAt" = $1
       WHERE "token" = ANY($2::text[])
         AND "deletedAt" IS NULL`,
      [lastAccessedAt, tokens],
    )
  }
}
