import {
  JobProcessor,
  type JobProcessorInterface,
} from "@lyrolab/nest-shared/queue"
import { Injectable } from "@nestjs/common"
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
import { describeSafely } from "modules/account/deletion/outside/outside-error"
import { AccountDeletionService } from "modules/account/deletion/services/account-deletion.service"
import { UnusedAccountsService } from "modules/account/deletion/services/unused-accounts.service"
import { UnusedLoginsService } from "modules/account/deletion/services/unused-logins.service"
import { runWhileScheduled } from "modules/shared/helpers/run-while-scheduled"

/**
 * The queue writes the error of a job in the log and in Redis, and an error of
 * the database holds the parameters of its query: only a safe one leaves.
 */
export const failSafely = async (work: () => Promise<void>): Promise<void> => {
  try {
    await work()
  } catch (error) {
    throw new Error(describeSafely(error))
  }
}

/** Finishes the deletions, and forgets who the old ones were about. */
@Injectable()
@JobProcessor({
  name: ACCOUNT_DELETION_JOB,
  cron: ACCOUNT_DELETION_CRON || undefined,
  queue: DEFAULT_QUEUE,
})
export class AccountDeletionJob implements JobProcessorInterface {
  constructor(private readonly deletion: AccountDeletionService) {}

  process() {
    return failSafely(() =>
      runWhileScheduled(ACCOUNT_DELETION_JOB, ACCOUNT_DELETION_CRON, () =>
        this.deletion.finishAll(),
      ),
    )
  }
}

@Injectable()
@JobProcessor({
  name: UNUSED_ACCOUNTS_JOB,
  cron: UNUSED_ACCOUNTS_CRON || undefined,
  queue: DEFAULT_QUEUE,
})
export class UnusedAccountsJob implements JobProcessorInterface {
  constructor(private readonly unusedAccounts: UnusedAccountsService) {}

  process() {
    return failSafely(() =>
      runWhileScheduled(UNUSED_ACCOUNTS_JOB, UNUSED_ACCOUNTS_CRON, () =>
        this.unusedAccounts.run(),
      ),
    )
  }
}

@Injectable()
@JobProcessor({
  name: UNUSED_LOGINS_JOB,
  cron: UNUSED_LOGINS_CRON || undefined,
  queue: DEFAULT_QUEUE,
})
export class UnusedLoginsJob implements JobProcessorInterface {
  constructor(private readonly unusedLogins: UnusedLoginsService) {}

  process() {
    return failSafely(() =>
      runWhileScheduled(UNUSED_LOGINS_JOB, UNUSED_LOGINS_CRON, () =>
        this.unusedLogins.run(),
      ),
    )
  }
}
