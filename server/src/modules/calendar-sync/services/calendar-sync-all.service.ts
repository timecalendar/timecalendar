import { QueueService } from "@lyrolab/nest-shared/queue"
import { Injectable, Logger, Optional } from "@nestjs/common"
import { USER_SYNC_CONCURRENCY } from "modules/calendar-sync/calendar-sync.constants"
import {
  SYNC_CALENDAR_JOB,
  syncCalendarJobOptions,
} from "modules/calendar-sync/jobs/sync-calendar.job"
import {
  CalendarSyncContext,
  CalendarSyncAbortError,
  isCalendarSyncAbort,
} from "modules/calendar-sync/models/calendar-sync-context"
import { CalendarSyncFailure } from "modules/calendar-sync/models/calendar-sync-failure"
import { SyncCalendarsDto } from "modules/calendar-sync/models/dto/sync-calendars.dto"
import { CalendarSyncService } from "modules/calendar-sync/services/calendar-sync.service"
import { Calendar } from "modules/calendar/models/calendar.entity"
import {
  CalendarRepository,
  CalendarSyncMetadataRow,
} from "modules/calendar/repositories/calendar.repository"
import {
  CalendarService,
  SerializedCalendarsPayload,
} from "modules/calendar/services/calendar.service"
import { School } from "modules/school/models/school.entity"
import { toErrorType } from "modules/shared/utils/to-error-type"
import { withCalendarSyncSpan } from "modules/calendar-sync/calendar-sync-tracing"
import {
  CalendarSyncMetricsService,
  CalendarSyncOutcome,
} from "./calendar-sync-metrics.service"
import { ActiveUsersMetricsService } from "./active-users-metrics.service"

const logger = new Logger("CalendarSyncAllService")

const metadataRowToSyncCalendar = (row: CalendarSyncMetadataRow): Calendar =>
  ({
    id: row.id,
    token: row.token,
    name: row.name,
    url: row.url,
    schoolName: row.schoolName,
    schoolId: row.schoolId ?? undefined,
    school: row.schoolId
      ? ({
          id: row.schoolId,
          code: row.schoolCode ?? undefined,
          name: row.schoolEntityName ?? undefined,
        } as School)
      : undefined,
    lastUpdatedAt: row.lastUpdatedAt,
    syncPlannedAt: row.syncPlannedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }) as Calendar

@Injectable()
export class CalendarSyncAllService {
  constructor(
    private readonly calendarSyncService: CalendarSyncService,
    private readonly calendarRepository: CalendarRepository,
    private readonly calendarService: CalendarService,
    private readonly metrics: CalendarSyncMetricsService,
    @Optional()
    private readonly activeUsersMetrics?: ActiveUsersMetricsService,
    @Optional()
    private readonly queueService?: QueueService,
  ) {}

  private enqueueRevalidation(calendarIds: string[]): void {
    if (calendarIds.length === 0 || !this.queueService) return
    try {
      void this.queueService
        .addBulk(
          calendarIds.map((calendarId) => ({
            name: SYNC_CALENDAR_JOB,
            data: { calendarId },
            opts: { jobId: calendarId, ...syncCalendarJobOptions },
          })),
        )
        .catch((error: unknown) => {
          logger.error(
            `Background calendar refresh enqueue failed: ${toErrorType(error)}`,
          )
        })
    } catch (error: unknown) {
      logger.error(
        `Background calendar refresh enqueue failed: ${toErrorType(error)}`,
      )
    }
  }

  supportsSerializedFastPath(): boolean {
    return (
      typeof this.calendarRepository.findMetadataForSync === "function" &&
      typeof this.calendarService.findCalendarsForPublicSerialized ===
        "function"
    )
  }

  async syncAllForUser(
    {
      tokens,
      background = false,
      staleWhileRevalidate = false,
    }: SyncCalendarsDto,
    context: CalendarSyncContext = {},
  ) {
    return withCalendarSyncSpan("calendar_sync.batch", async () => {
      const startedAt = performance.now()
      let outcome: CalendarSyncOutcome = "success"
      let counts = { selected: 0, started: 0, completed: 0 }
      try {
        let calendars: Calendar[] = []
        const revalidateCalendarIds: string[] = []
        if (!background) {
          const canRevalidateInBackground =
            staleWhileRevalidate &&
            this.queueService !== undefined &&
            typeof this.calendarRepository.findMetadataForSync === "function"
          if (canRevalidateInBackground) {
            const nowMs = Date.now()
            const metadata = await withCalendarSyncSpan(
              "calendar_sync.candidate_selection",
              () =>
                this.metrics.measurePhase("candidate_selection", () =>
                  this.calendarRepository.findMetadataForSync(tokens),
                ),
            )
            const dueRows = metadata
              .filter((row) => row.syncPlannedAt.getTime() < nowMs)
              .sort(
                (a, b) => a.syncPlannedAt.getTime() - b.syncPlannedAt.getTime(),
              )
            for (const row of dueRows) {
              if (row.contentCtid !== null) {
                revalidateCalendarIds.push(row.id)
              } else {
                calendars.push(metadataRowToSyncCalendar(row))
              }
            }
          } else {
            calendars = await withCalendarSyncSpan(
              "calendar_sync.candidate_selection",
              () =>
                this.metrics.measurePhase("candidate_selection", () =>
                  this.calendarRepository.findDueForSync({
                    syncPlannedBefore: new Date(),
                    filterByTokens: tokens,
                  }),
                ),
            )
          }
        }
        this.enqueueRevalidation(revalidateCalendarIds)
        counts.selected = calendars.length
        counts = {
          ...counts,
          ...(await runBoundedCalendarSync(
            calendars,
            (calendar) =>
              withCalendarSyncSpan("calendar_sync.calendar_work", () =>
                this.metrics.measurePhase("calendar_work", () =>
                  this.calendarSyncService.sync(calendar, {
                    ...context,
                    returnFullEntity: false,
                  }),
                ),
              ),
            context.signal,
          )),
        }
        if (context.signal?.reason instanceof CalendarSyncAbortError) {
          outcome =
            context.signal.reason.kind === "deadline"
              ? "partial_deadline"
              : "client_cancelled"
        }
        const [, response] = await Promise.all([
          background
            ? Promise.resolve()
            : this.calendarRepository.setCalendarsLastAccessedAt(
                tokens,
                new Date(),
              ),
          withCalendarSyncSpan("calendar_sync.response_hydration", () =>
            this.metrics.measurePhase("response_hydration", () =>
              this.calendarService.findCalendarsForPublic(tokens),
            ),
          ),
        ])
        if (!background && response.length > 0) {
          void this.activeUsersMetrics?.recordSync(
            response.map((c) => c.calendar.token),
          )
        }
        return response
      } catch (error) {
        outcome = "error"
        throw error
      } finally {
        this.metrics.recordBatch(
          performance.now() - startedAt,
          outcome,
          counts,
          background,
        )
      }
    })
  }

  /**
   * Fast HTTP path of the two calendar sync routes:
   *  1. One lightweight metadata query checks due status AND reads `ctid` versions
   *     without touching megabytes of `calendar_content.events`.
   *  2. Only due calendars run upstream fetch/parse/diff/persist.
   *  3. Warm path reuses the already-fetched metadata and serves pre-serialized /
   *     pre-gzipped JSON directly while updating `lastAccessedAt` in parallel.
   *
   * With `background`, only the reads: no fetch, no `lastAccessedAt`, and the
   * student is not counted as active.
   */
  async syncAllForUserSerialized(
    {
      tokens,
      background = false,
      staleWhileRevalidate = false,
    }: SyncCalendarsDto,
    context: CalendarSyncContext = {},
    { wantsGzip = false, withStatuses = false } = {},
  ): Promise<SerializedCalendarsPayload> {
    return withCalendarSyncSpan("calendar_sync.batch", async () => {
      const startedAt = performance.now()
      let outcome: CalendarSyncOutcome = "success"
      let counts = { selected: 0, started: 0, completed: 0 }
      try {
        const now = new Date()
        const metadata = await withCalendarSyncSpan(
          "calendar_sync.candidate_selection",
          () =>
            this.metrics.measurePhase("candidate_selection", () =>
              this.calendarRepository.findMetadataForSync(tokens),
            ),
        )

        const dueRows: CalendarSyncMetadataRow[] = []
        const nowMs = now.getTime()
        for (let i = 0; i < metadata.length; i++) {
          if (!background && metadata[i].syncPlannedAt.getTime() < nowMs) {
            dueRows.push(metadata[i])
          }
        }
        // Preserve ascending syncPlannedAt priority order
        dueRows.sort(
          (a, b) => a.syncPlannedAt.getTime() - b.syncPlannedAt.getTime(),
        )

        const dueCalendars: Calendar[] = []
        const revalidateCalendarIds: string[] = []
        const canRevalidateInBackground =
          staleWhileRevalidate && this.queueService !== undefined
        for (let i = 0; i < dueRows.length; i++) {
          const row = dueRows[i]
          if (canRevalidateInBackground && row.contentCtid !== null) {
            revalidateCalendarIds.push(row.id)
          } else {
            dueCalendars.push(metadataRowToSyncCalendar(row))
          }
        }

        this.enqueueRevalidation(revalidateCalendarIds)

        counts.selected = dueCalendars.length
        if (dueCalendars.length > 0) {
          counts = {
            ...counts,
            ...(await runBoundedCalendarSync(
              dueCalendars,
              (calendar) =>
                withCalendarSyncSpan("calendar_sync.calendar_work", () =>
                  this.metrics.measurePhase("calendar_work", () =>
                    this.calendarSyncService.sync(calendar, {
                      ...context,
                      returnFullEntity: false,
                    }),
                  ),
                ),
              context.signal,
            )),
          }
        }
        if (context.signal?.reason instanceof CalendarSyncAbortError) {
          outcome =
            context.signal.reason.kind === "deadline"
              ? "partial_deadline"
              : "client_cancelled"
        }

        // Only touch `lastAccessedAt` for calendars that haven't been marked
        // within the last 5 minutes (inactivity pruning is 14 days). Eliminates
        // hot-row lock contention and MVCC churn on repeated warm mobile syncs.
        const STALE_ACCESS_MS = 5 * 60_000
        const accessNow = new Date()
        const accessNowMs = accessNow.getTime()
        const tokensNeedingAccessUpdate: string[] = []
        for (let i = 0; i < metadata.length; i++) {
          const last = metadata[i].lastAccessedAt
          if (
            !last ||
            Math.abs(accessNowMs - last.getTime()) >= STALE_ACCESS_MS
          ) {
            tokensNeedingAccessUpdate.push(metadata[i].token)
          }
        }

        // If any calendar was due/synced, refresh metadata so `contentCtid` &
        // `lastUpdatedAt` reflect the newly committed rows. On the warm path
        // (0 due calendars), reuse the metadata we already fetched!
        const [, response] = await Promise.all([
          !background && tokensNeedingAccessUpdate.length > 0
            ? this.calendarRepository.setCalendarsLastAccessedAt(
                tokensNeedingAccessUpdate,
                accessNow,
              )
            : Promise.resolve(),
          withCalendarSyncSpan("calendar_sync.response_hydration", () =>
            this.metrics.measurePhase("response_hydration", () =>
              this.calendarService.findCalendarsForPublicSerialized(tokens, {
                preloadedMetadata:
                  dueCalendars.length === 0 ? metadata : undefined,
                wantsGzip,
                withStatuses,
              }),
            ),
          ),
        ])
        if (!background && metadata.length > 0) {
          void this.activeUsersMetrics?.recordSync(
            metadata.map((row) => row.token),
          )
        }
        return response
      } catch (error) {
        outcome = "error"
        throw error
      } finally {
        this.metrics.recordBatch(
          performance.now() - startedAt,
          outcome,
          counts,
          background,
        )
      }
    })
  }
}

export const runBoundedCalendarSync = async <T>(
  calendars: T[],
  sync: (calendar: T) => Promise<unknown>,
  signal?: AbortSignal,
) => {
  let nextIndex = 0
  let started = 0
  let completed = 0
  const worker = async () => {
    while (!signal?.aborted) {
      const index = nextIndex++
      if (index >= calendars.length) return
      started++
      await sync(calendars[index]).catch((error: unknown) => {
        // One calendar that cannot be refreshed must not fail the user's whole
        // batch: the answer carries the classes saved before.
        if (error instanceof CalendarSyncFailure || isCalendarSyncAbort(error))
          return
        // Our fault, not the school's. The type only: a database message can
        // quote the classes.
        logger.error(`Refresh of a calendar failed: ${toErrorType(error)}`)
      })
      completed++
    }
  }

  await Promise.all(
    Array.from(
      { length: Math.min(USER_SYNC_CONCURRENCY, calendars.length) },
      worker,
    ),
  )
  return { started, completed }
}
