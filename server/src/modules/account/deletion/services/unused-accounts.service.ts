import { Inject, Injectable, Logger } from "@nestjs/common"
import {
  RETENTION_UNUSED_ACCOUNT_MONTHS,
  RETENTION_UNUSED_ACCOUNT_WARNING_DAYS,
} from "config/constants"
import { subDays, subMonths } from "date-fns"
import {
  DELETION_SETTINGS,
  type DeletionSettings,
} from "modules/account/deletion/deletion-settings"
import { MAX_FAILURES_IN_A_ROW } from "modules/account/deletion/deletion.constants"
import {
  LoginAdmin,
  LoginGone,
} from "modules/account/deletion/outside/login-admin"
import {
  describeSafely,
  OutsideError,
} from "modules/account/deletion/outside/outside-error"
import {
  AddressRefused,
  UnusedAccountMail,
} from "modules/account/deletion/outside/unused-account-mail"
import {
  AccountDeletionRepository,
  type AccountLogin,
} from "modules/account/deletion/repositories/account-deletion.repository"
import { AccountDeletionService } from "modules/account/deletion/services/account-deletion.service"
import { AccountSwitches } from "modules/client-configuration/services/account-switches.service"

/** Of each, in one run. A mistake then stays small enough to see and stop. */
export const UNUSED_ACCOUNTS_LIMIT = 200

/**
 * Writes to who has not used an account for 23 months, and deletes it after 24.
 * It works at any rhythm: what is due waits for the next run.
 */
@Injectable()
export class UnusedAccountsService {
  private readonly logger = new Logger(UnusedAccountsService.name)

  constructor(
    private readonly repository: AccountDeletionRepository,
    private readonly switches: AccountSwitches,
    private readonly logins: LoginAdmin,
    private readonly mail: UnusedAccountMail,
    private readonly deletion: AccountDeletionService,
    @Inject(DELETION_SETTINGS) private readonly settings: DeletionSettings,
  ) {}

  /** `clock` is read again at each email: the 30 days start when it left. */
  async run(clock = () => new Date()): Promise<void> {
    const { keptLogins } = this.settings
    if (!keptLogins)
      throw new OutsideError(
        "ACCOUNT_KEPT_LOGINS holds something else than ids",
      )
    // During a pause nobody can show that they still use their account.
    if (!(await this.switches.isSyncOn())) {
      const count = await this.repository.forgetWarnings()
      this.logger.log(
        `Sync is paused: no unused account is touched, and ${count} will be told again`,
      )
      return
    }
    await this.deleteExpired(clock(), keptLogins)
    await this.warn(clock, keptLogins)
  }

  /** Both must have passed: 24 months, and 30 days since the email left. */
  private async deleteExpired(now: Date, kept: readonly string[]) {
    const unusedSince = subMonths(now, RETENTION_UNUSED_ACCOUNT_MONTHS)
    const warnedBefore = subDays(now, RETENTION_UNUSED_ACCOUNT_WARNING_DAYS)
    const expired = await this.repository.findExpired(
      unusedSince,
      warnedBefore,
      kept,
    )
    if (expired.length === 0) return
    this.logger.log(
      `${expired.length} accounts to delete, at most ${UNUSED_ACCOUNTS_LIMIT} now`,
    )

    let deleted = 0
    for (const account of expired.slice(0, UNUSED_ACCOUNTS_LIMIT)) {
      const closed = await this.repository.close(
        account,
        // Somebody may have opened the app since the count.
        ({ lastUsedAt, unusedWarningSentAt }) =>
          lastUsedAt <= unusedSince &&
          unusedWarningSentAt !== null &&
          unusedWarningSentAt > lastUsedAt &&
          unusedWarningSentAt <= warnedBefore,
      )
      if (closed) deleted += 1
    }
    // The job writes the records and erases the logins.
    if (deleted > 0) await this.deletion.wakeJob()
    this.logger.log(`${deleted} unused accounts deleted`)
  }

  private async warn(clock: () => Date, kept: readonly string[]) {
    if (!this.mail.isConfigured || !this.logins.issuer) return
    // A month before the end, in months like the end itself.
    const unusedSince = subMonths(clock(), RETENTION_UNUSED_ACCOUNT_MONTHS - 1)
    const candidates = await this.repository.findToWarn(
      this.logins.issuer,
      unusedSince,
      kept,
    )
    if (candidates.length === 0) return
    this.logger.log(
      `${candidates.length} accounts to write to, at most ${UNUSED_ACCOUNTS_LIMIT} now`,
    )

    const counts = { sent: 0, withoutAddress: 0, failed: 0 }
    let inARow = 0
    let lastError: unknown
    for (const account of candidates) {
      if (counts.sent === UNUSED_ACCOUNTS_LIMIT) break
      if (inARow === MAX_FAILURES_IN_A_ROW) break
      try {
        if (await this.warnOne(account, unusedSince, clock)) counts.sent += 1
        else counts.withoutAddress += 1
        inARow = 0
      } catch (error) {
        lastError = error
        counts.failed += 1
        if (!(error instanceof AddressRefused)) inARow += 1
      }
    }
    // Without a login or an address nobody is warned, so nothing is deleted:
    // a login that is missing is never a reason to erase an account.
    this.logger.log(
      `Unused accounts: ${counts.sent} emails sent, ${counts.withoutAddress} without an address, ${counts.failed} failed`,
    )
    if (counts.failed > 0)
      throw new OutsideError(
        `${counts.failed} emails were not sent: ${describeSafely(lastError)}`,
      )
  }

  /** The date is written after the email left, so a failure starts nothing. */
  private async warnOne(
    { id, subject }: AccountLogin,
    unusedSince: Date,
    clock: () => Date,
  ): Promise<boolean> {
    if (!(await this.repository.isUnused(id, unusedSince))) return false
    const address = await this.logins.readAddress(subject).catch((error) => {
      if (error instanceof LoginGone) return null
      throw error
    })
    if (!address) return false
    await this.mail.send(address)
    await this.repository.setWarned(id, unusedSince, clock())
    return true
  }
}
