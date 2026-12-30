import { JobProcessor, JobProcessorInterface } from "@lyrolab/nest-shared/queue"
import { Injectable, Optional } from "@nestjs/common"
import { Job, JobsOptions, UnrecoverableError } from "bullmq"
import { SYNC_QUEUE } from "config/queues"
import { CalendarRevalidationTracker } from "modules/calendar-sync/services/calendar-revalidation-tracker.service"
import { CalendarSyncService } from "modules/calendar-sync/services/calendar-sync.service"
import { CalendarRepository } from "modules/calendar/repositories/calendar.repository"
import { CalendarSyncFailure } from "modules/calendar-sync/models/calendar-sync-failure"

export const SYNC_CALENDAR_JOB = "sync_calendar"

export type SyncCalendarJobData = {
  calendarId: string
}

// Design D3: `jobId = calendarId` dedups against ANY still-stored job, so
// both completed and failed jobs must vanish immediately — BullMQ's age-based
// `removeOnFail` only trims lazily on later failures, which would wedge future
// re-enqueues for that calendar. Failure visibility comes from job-run logs +
// OTel metrics, not from Redis retention.
export const syncCalendarJobOptions: JobsOptions = {
  attempts: 3,
  backoff: { type: "exponential", delay: 60_000 },
  removeOnComplete: true,
  removeOnFail: true,
}

@Injectable()
@JobProcessor({ name: SYNC_CALENDAR_JOB, queue: SYNC_QUEUE })
export class SyncCalendarJob implements JobProcessorInterface {
  constructor(
    private readonly calendarRepository: CalendarRepository,
    private readonly calendarSyncService: CalendarSyncService,
    @Optional()
    private readonly revalidationTracker?: CalendarRevalidationTracker,
  ) {}

  async process(job: Job<SyncCalendarJobData>) {
    const run = async () => {
      const calendar =
        typeof this.calendarRepository.findOneForSync === "function"
          ? await this.calendarRepository.findOneForSync(job.data.calendarId)
          : await this.calendarRepository.findOneOrNull(job.data.calendarId)
      if (!calendar) return

      try {
        await this.calendarSyncService.sync(calendar, {
          returnFullEntity: false,
        })
      } catch (error) {
        if (
          error instanceof CalendarSyncFailure &&
          error.disposition === "terminal"
        )
          throw new UnrecoverableError(error.message)
        throw error
      }
    }

    if (this.revalidationTracker) {
      await this.revalidationTracker.track(job.data.calendarId, run)
      return
    }
    await run()
  }
}
