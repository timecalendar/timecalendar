import { getQueueToken } from "@nestjs/bullmq"
import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
} from "@nestjs/common"
import { ModuleRef } from "@nestjs/core"
import type { Queue } from "bullmq"
import {
  ACCOUNT_DELETION_CRON,
  UNUSED_ACCOUNTS_CRON,
  UNUSED_LOGINS_CRON,
} from "config/constants"
import { DEFAULT_QUEUE } from "config/queues"
import {
  ACCOUNT_DELETION_JOB,
  UNUSED_ACCOUNTS_JOB,
  UNUSED_LOGINS_JOB,
} from "modules/account/deletion/deletion.constants"
import {
  DELETION_SETTINGS,
  type DeletionSettings,
  describeMissing,
} from "modules/account/deletion/deletion-settings"
import { isTestEnv } from "modules/shared/helpers/check-environment"

/** At start: says once what is off, and stops a job whose cron was emptied. */
@Injectable()
export class DeletionStartService implements OnApplicationBootstrap {
  private readonly logger = new Logger("AccountDeletion")

  constructor(
    private readonly moduleRef: ModuleRef,
    @Inject(DELETION_SETTINGS) private readonly settings: DeletionSettings,
  ) {}

  async onApplicationBootstrap() {
    if (isTestEnv()) return
    const missing = describeMissing(this.settings)
    if (missing.length > 0)
      this.logger.warn(`Absent or unreadable, so off: ${missing.join("; ")}`)

    // The schedule of a job lives in Redis, and survives a new deployment.
    const queue = this.moduleRef.get<Queue>(getQueueToken(DEFAULT_QUEUE), {
      strict: false,
    })
    for (const [job, cron] of [
      [ACCOUNT_DELETION_JOB, ACCOUNT_DELETION_CRON],
      [UNUSED_ACCOUNTS_JOB, UNUSED_ACCOUNTS_CRON],
      [UNUSED_LOGINS_JOB, UNUSED_LOGINS_CRON],
    ])
      if (!cron && (await queue.removeJobScheduler(job)))
        this.logger.log(`${job} has no cron any more: its schedule is removed`)
  }
}
