import { QueueService } from "@lyrolab/nest-shared/queue"
import { Injectable, Logger, Optional } from "@nestjs/common"
import { USER_SYNC_CONCURRENCY } from "modules/calendar-sync/calendar-sync.constants"
import { SyncMode } from "modules/calendar-sync/helpers/sync-http.helper"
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
import { CalendarRevalidationTracker } from "modules/calendar-sync/services/calendar-revalidation-tracker.service"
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
import { ContentEncoding } from "modules/shared/http/accept-encoding"
import { toErrorType } from "modules/shared/utils/to-error-type"
import { withCalendarSyncSpan } from "modules/calendar-sync/calendar-sync-tracing"
import {
  CalendarSyncMetricsService,
  CalendarSyncOutcome,
} from "./calendar-sync-metrics.service"
import { ActiveUsersMetricsService } from "./active-users-metrics.service"

const logger = new Logger("CalendarSyncAllService")

/** Upper bound on waiting for BullMQ `addBulk` before returning cached SWR data. */
export const REVALIDATION_ENQUEUE_TIMEOUT_MS = 250

type EnqueueRevalidationResult = "skipped" | "enqueued" | "failed" | "timeout"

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
    @Optional()
    private readonly revalidationTracker?: CalendarRevalidationTracker,
  ) {}

  private async enqueueRevalidation(
    calendarIds: string[],
    signal?: AbortSignal,
  ): Promise<EnqueueRevalidationResult> {
    if (calendarIds.length === 0 || !this.queueService) return "skipped"
    const queuedToken = this.revalidationTracker?.markQueued(calendarIds)
    let addBulkPromise: Promise<unknown>
    try {
      addBulkPromise = this.queueService.addBulk(
        calendarIds.map((calendarId) => ({
          name: SYNC_CALENDAR_JOB,
          data: { calendarId },
          opts: { jobId: calendarId, ...syncCalendarJobOptions },
        })),
      )
    } catch (error: unknown) {
      logger.error(
        `Background calendar refresh enqueue failed: ${toErrorType(error)}`,
      )
      this.revalidationTracker?.clearQueued(calendarIds, queuedToken)
      return "failed"
    }

    // Always attach a rejection handler to the background promise so a late
    // failure after the timeout never surfaces as an unhandled rejection and
    // clears the pending marker.
    const settled: Promise<EnqueueRevalidationResult> = addBulkPromise.then(
      (): EnqueueRevalidationResult => "enqueued",
      (error: unknown): EnqueueRevalidationResult => {
        logger.error(
          `Background calendar refresh enqueue failed: ${toErrorType(error)}`,
        )
        this.revalidationTracker?.clearQueued(calendarIds, queuedToken)
        return "failed"
      },
    )

    if (signal?.aborted) return "timeout"

    let timer: ReturnType<typeof setTimeout> | undefined
    let onAbort: (() => void) | undefined
    const bounded = new Promise<"timeout">((resolve) => {
      timer = setTimeout(
        () => resolve("timeout"),
        REVALIDATION_ENQUEUE_TIMEOUT_MS,
      )
      timer.unref?.()
      if (signal) {
        onAbort = () => resolve("timeout")
        signal.addEventListener("abort", onAbort, { once: true })
      }
    })

    try {
      const result = await Promise.race([settled, bounded])
      if (result === "timeout") {
        logger.warn(
          `Background calendar refresh enqueue timed out after ${REVALIDATION_ENQUEUE_TIMEOUT_MS}ms`,
        )
      }
      return result
    } finally {
      if (timer !== undefined) clearTimeout(timer)
      if (signal && onAbort) signal.removeEventListener("abort", onAbort)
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
    { tokens, background = false }: SyncCalendarsDto,
    context: CalendarSyncContext = {},
    { syncMode = "sync" }: { syncMode?: SyncMode } = {},
  ) {
    return withCalendarSyncSpan("calendar_sync.batch", async () => {
      const startedAt = performance.now()
      let outcome: CalendarSyncOutcome = "success"
      let counts = { selected: 0, started: 0, completed: 0 }
      const isReadOnly = background || syncMode === "cache-only"
      try {
        let calendars: Calendar[] = []
        let allCalendarIds: string[] = []
        const revalidateCalendarIds: string[] = []
        if (!isReadOnly) {
          const canUseMetadata =
            typeof this.calendarRepository.findMetadataForSync === "function"
          const canRevalidateInBackground =
            syncMode === "swr" &&
            this.queueService !== undefined &&
            canUseMetadata
          if (
            canRevalidateInBackground ||
            (syncMode === "sync" &&
              this.revalidationTracker !== undefined &&
              canUseMetadata)
          ) {
            const nowMs = Date.now()
            const metadata = await withCalendarSyncSpan(
              "calendar_sync.candidate_selection",
              () =>
                this.metrics.measurePhase("candidate_selection", () =>
                  this.calendarRepository.findMetadataForSync(tokens),
                ),
            )
            allCalendarIds = metadata.map((row) => row.id)
            const dueRows = metadata
              .filter((row) => row.syncPlannedAt.getTime() < nowMs)
              .sort(
                (a, b) => a.syncPlannedAt.getTime() - b.syncPlannedAt.getTime(),
              )
            for (const row of dueRows) {
              if (canRevalidateInBackground && row.contentCtid !== null) {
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
        const enqueuePromise = this.enqueueRevalidation(
          revalidateCalendarIds,
          context.signal,
        )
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
        if (calendars.length > 0) {
          this.revalidationTracker?.clearQueued(
            calendars.map((calendar) => calendar.id),
          )
        }
        if (
          !isReadOnly &&
          syncMode === "sync" &&
          !context.signal?.aborted &&
          this.revalidationTracker &&
          allCalendarIds.length > 0
        ) {
          await this.revalidationTracker.waitForRevalidating(
            allCalendarIds,
            context.signal,
          )
        }
        await enqueuePromise
        if (context.signal?.reason instanceof CalendarSyncAbortError) {
          outcome =
            context.signal.reason.kind === "deadline"
              ? "partial_deadline"
              : "client_cancelled"
        }
        const [, response] = await Promise.all([
          isReadOnly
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
        if (!isReadOnly && response.length > 0) {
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
   *  2. Only due calendars run upstream fetch/parse/diff/persist (or are enqueued
   *     for background revalidation under `X-Sync-Mode: swr`).
   *  3. Warm path reuses the already-fetched metadata and serves pre-serialized /
   *     pre-gzipped JSON directly while updating `lastAccessedAt` in parallel.
   *
   * With `background` or `X-Sync-Mode: cache-only`, only the reads run: no fetch,
   * no background enqueue, no `lastAccessedAt`, and the student is not counted
   * as active.
   */
  async syncAllForUserSerialized(
    { tokens, background = false }: SyncCalendarsDto,
    context: CalendarSyncContext = {},
    {
      encoding,
      wantsGzip = false,
      withStatuses = false,
      ifNoneMatch,
      syncMode = "sync",
    }: {
      encoding?: ContentEncoding
      wantsGzip?: boolean
      withStatuses?: boolean
      ifNoneMatch?: string | string[]
      syncMode?: SyncMode
    } = {},
  ): Promise<SerializedCalendarsPayload> {
    return withCalendarSyncSpan("calendar_sync.batch", async () => {
      const startedAt = performance.now()
      let outcome: CalendarSyncOutcome = "success"
      let counts = { selected: 0, started: 0, completed: 0 }
      const isReadOnly = background || syncMode === "cache-only"
      try {
        const now = new Date()
        const metadata = await withCalendarSyncSpan(
          "calendar_sync.candidate_selection",
          () =>
            this.metrics.measurePhase("candidate_selection", () =>
              this.calendarRepository.findMetadataForSync(tokens),
            ),
        )
        const allCalendarIds = metadata.map((row) => row.id)

        const dueRows: CalendarSyncMetadataRow[] = []
        const nowMs = now.getTime()
        if (!isReadOnly) {
          for (let i = 0; i < metadata.length; i++) {
            if (metadata[i].syncPlannedAt.getTime() < nowMs) {
              dueRows.push(metadata[i])
            }
          }
          // Preserve ascending syncPlannedAt priority order
          dueRows.sort(
            (a, b) => a.syncPlannedAt.getTime() - b.syncPlannedAt.getTime(),
          )
        }

        const dueCalendars: Calendar[] = []
        const revalidateCalendarIds: string[] = []
        const canRevalidateInBackground =
          syncMode === "swr" && this.queueService !== undefined
        for (let i = 0; i < dueRows.length; i++) {
          const row = dueRows[i]
          if (canRevalidateInBackground && row.contentCtid !== null) {
            revalidateCalendarIds.push(row.id)
          } else {
            dueCalendars.push(metadataRowToSyncCalendar(row))
          }
        }

        const enqueuePromise = this.enqueueRevalidation(
          revalidateCalendarIds,
          context.signal,
        )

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
          this.revalidationTracker?.clearQueued(
            dueCalendars.map((calendar) => calendar.id),
          )
        }

        // If a synchronous (manual) refresh encounters a calendar whose
        // `syncPlannedAt` was already moved forward by an active SWR worker,
        // wait for that worker to finish so we return the freshly synced data.
        let waitedForRevalidation = false
        if (
          !isReadOnly &&
          syncMode === "sync" &&
          !context.signal?.aborted &&
          this.revalidationTracker &&
          allCalendarIds.length > 0
        ) {
          waitedForRevalidation =
            await this.revalidationTracker.waitForRevalidating(
              allCalendarIds,
              context.signal,
            )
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
        if (!isReadOnly) {
          for (let i = 0; i < metadata.length; i++) {
            const last = metadata[i].lastAccessedAt
            if (
              !last ||
              Math.abs(accessNowMs - last.getTime()) >= STALE_ACCESS_MS
            ) {
              tokensNeedingAccessUpdate.push(metadata[i].token)
            }
          }
        }

        const shouldReloadMetadata =
          dueCalendars.length > 0 || waitedForRevalidation

        // If any calendar was due/synced or awaited a background worker, reload
        // metadata so `contentCtid` & `lastUpdatedAt` reflect newly committed
        // rows. On the warm path, reuse the metadata we already fetched!
        const [enqueueResult, , response] = await Promise.all([
          enqueuePromise,
          !isReadOnly && tokensNeedingAccessUpdate.length > 0
            ? this.calendarRepository.setCalendarsLastAccessedAt(
                tokensNeedingAccessUpdate,
                accessNow,
              )
            : Promise.resolve(),
          withCalendarSyncSpan("calendar_sync.response_hydration", () =>
            this.metrics.measurePhase("response_hydration", () =>
              this.calendarService.findCalendarsForPublicSerialized(tokens, {
                preloadedMetadata: shouldReloadMetadata ? undefined : metadata,
                encoding,
                wantsGzip,
                withStatuses,
                ifNoneMatch,
              }),
            ),
          ),
        ])

        let revalidating = false
        if (!background && (syncMode === "swr" || syncMode === "cache-only")) {
          if (enqueueResult === "enqueued") {
            revalidating = true
          } else if (enqueueResult === "skipped") {
            revalidating =
              (await this.revalidationTracker?.hasAnyRevalidating(
                allCalendarIds,
              )) === true
          }
        }

        if (!isReadOnly && metadata.length > 0) {
          void this.activeUsersMetrics?.recordSync(
            metadata.map((row) => row.token),
          )
        }
        return revalidating ? { ...response, revalidating: true } : response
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
