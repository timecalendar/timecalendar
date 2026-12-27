import { getQueueToken } from "@nestjs/bullmq"
import { Injectable, Logger, OnApplicationBootstrap } from "@nestjs/common"
import { ModuleRef } from "@nestjs/core"
import { Queue } from "bullmq"
import { BACKGROUND_REFRESH_ENABLED } from "config/constants"
import { NOTIFICATIONS_QUEUE } from "config/queues"
import { DAILY_REFRESH_JOB } from "modules/notifier/jobs/daily-refresh.job"
import { isTestEnv } from "modules/shared/helpers/check-environment"

// As SyncSchedulerStateService: a schedule stays in Redis, so turning
// BACKGROUND_REFRESH_ENABLED off must also remove the one of an earlier start.
@Injectable()
export class DailyRefreshSchedulerService implements OnApplicationBootstrap {
  private readonly logger = new Logger(DailyRefreshSchedulerService.name)

  constructor(private readonly moduleRef: ModuleRef) {}

  async onApplicationBootstrap() {
    if (isTestEnv() || BACKGROUND_REFRESH_ENABLED) return
    const queue = this.moduleRef.get<Queue>(
      getQueueToken(NOTIFICATIONS_QUEUE),
      { strict: false },
    )
    if (await queue.removeJobScheduler(DAILY_REFRESH_JOB))
      this.logger.log(`Removed the ${DAILY_REFRESH_JOB} schedule`)
  }
}
