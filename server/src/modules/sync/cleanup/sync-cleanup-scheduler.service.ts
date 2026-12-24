import { getQueueToken } from "@nestjs/bullmq"
import { Injectable, Logger, OnApplicationBootstrap } from "@nestjs/common"
import { ModuleRef } from "@nestjs/core"
import { Queue } from "bullmq"
import { SYNC_CLEANUP_CRON } from "config/constants"
import { DEFAULT_QUEUE } from "config/queues"
import { isTestEnv } from "modules/shared/helpers/check-environment"
import { SYNC_CLEANUP_JOB } from "modules/sync/cleanup/sync-cleanup.constants"

// As DataRetentionSchedulerStateService: a schedule stays in Redis, so removing
// SYNC_CLEANUP_CRON must also remove the schedule of an earlier start.
@Injectable()
export class SyncCleanupSchedulerService implements OnApplicationBootstrap {
  private readonly logger = new Logger(SyncCleanupSchedulerService.name)

  constructor(private readonly moduleRef: ModuleRef) {}

  async onApplicationBootstrap() {
    if (isTestEnv() || SYNC_CLEANUP_CRON) return
    const queue = this.moduleRef.get<Queue>(getQueueToken(DEFAULT_QUEUE), {
      strict: false,
    })
    if (await queue.removeJobScheduler(SYNC_CLEANUP_JOB))
      this.logger.log(`Removed the ${SYNC_CLEANUP_JOB} schedule`)
  }
}
