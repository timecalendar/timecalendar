import { getQueueToken } from "@nestjs/bullmq"
import { Injectable, Logger, OnApplicationBootstrap } from "@nestjs/common"
import { ModuleRef } from "@nestjs/core"
import { Queue } from "bullmq"
import { DATA_RETENTION_CRON } from "config/constants"
import { DEFAULT_QUEUE } from "config/queues"
import { DATA_RETENTION_JOB } from "modules/data-retention/data-retention.constants"
import { isTestEnv } from "modules/shared/helpers/check-environment"

// Mirrors SyncSchedulerStateService: makes DATA_RETENTION_CRON a two-way switch
// so clearing it removes any persisted BullMQ scheduler from Redis.
@Injectable()
export class DataRetentionSchedulerStateService implements OnApplicationBootstrap {
  private readonly logger = new Logger(DataRetentionSchedulerStateService.name)

  constructor(private readonly moduleRef: ModuleRef) {}

  async onApplicationBootstrap() {
    if (isTestEnv()) return

    const queue = this.moduleRef.get<Queue>(getQueueToken(DEFAULT_QUEUE), {
      strict: false,
    })

    // One-shot cutover cleanup: calendar_log pruning moved into the unified
    // DataRetentionJob; remove any persisted legacy scheduler from Redis.
    const removedLegacy = await queue.removeJobScheduler("prune_calendar_log")
    if (removedLegacy) {
      this.logger.log(
        "Removed legacy prune_calendar_log scheduler (consolidated into data_retention)",
      )
    }

    if (DATA_RETENTION_CRON) return

    const removed = await queue.removeJobScheduler(DATA_RETENTION_JOB)
    if (removed) {
      this.logger.log(
        `Data retention cron is disabled (DATA_RETENTION_CRON is empty); removed the ${DATA_RETENTION_JOB} scheduler`,
      )
    }
  }
}
