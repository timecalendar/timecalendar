import { JobProcessor, JobProcessorInterface } from "@lyrolab/nest-shared/queue"
import { Injectable } from "@nestjs/common"
import { SYNC_CLEANUP_CRON } from "config/constants"
import { DEFAULT_QUEUE } from "config/queues"
import { runWhileScheduled } from "modules/shared/helpers/run-while-scheduled"
import { SYNC_CLEANUP_JOB } from "modules/sync/cleanup/sync-cleanup.constants"
import { SyncCleanupService } from "modules/sync/cleanup/sync-cleanup.service"

/** Never runs while `SYNC_CLEANUP_CRON` is absent. */
@Injectable()
@JobProcessor({
  name: SYNC_CLEANUP_JOB,
  cron: SYNC_CLEANUP_CRON || undefined,
  queue: DEFAULT_QUEUE,
})
export class SyncCleanupJob implements JobProcessorInterface {
  constructor(private readonly cleanup: SyncCleanupService) {}

  async process() {
    await runWhileScheduled(SYNC_CLEANUP_JOB, SYNC_CLEANUP_CRON, () =>
      this.cleanup.run(),
    )
  }
}
