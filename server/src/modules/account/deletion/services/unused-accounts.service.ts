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
import {
  MAX_FAILURES_IN_A_ROW,
  MAX_UNREACHABLE,
} from "modules/account/deletion/deletion.constants"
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

/** "used": the account is not unused any more. */
type Outcome = "sent" | "unreachable" | "used"

/**
 * Writes to who has not used an account for 23 months, and deletes it after 24.
 * When nobody can be written to, it waits the same 30 days without an email.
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

  /** `clock` is read again at each date: the 30 days start when it is written. */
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

  /** Both must have passed: 24 months, and the 30 days. */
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

    const counts = { sent: 0, unreachable: 0, used: 0, failed: 0 }
    const unreachable: AccountLogin[] = []
    let inARow = 0
    let lastError: unknown
    for (const account of candidates) {
      if (counts.sent === UNUSED_ACCOUNTS_LIMIT) break
      if (inARow === MAX_FAILURES_IN_A_ROW) break
      try {
        const outcome = await this.warnOne(account, unusedSince, clock)
        counts[outcome] += 1
        if (outcome === "unreachable") unreachable.push(account)
        // Only an email that left shows that both servers work.
        if (outcome === "sent") inARow = 0
      } catch (error) {
        lastError = error
        counts.failed += 1
        inARow += 1
      }
    }
    this.logger.log(
      `Unused accounts: ${counts.sent} emails sent, ${counts.unreachable} that nobody can be written to, ${counts.failed} failed`,
    )

    const problems: string[] = []
    if (counts.failed > 0)
      problems.push(
        `${counts.failed} emails were not sent: ${describeSafely(lastError)}`,
      )
    if (unreachable.length > 0) {
      const doubt =
        inARow === MAX_FAILURES_IN_A_ROW
          ? "the run stopped early"
          : await this.findDoubt(this.logins.issuer, unreachable)
      if (doubt)
        problems.push(
          `the 30 days of ${unreachable.length} accounts that nobody can be written to did not start: ${doubt}`,
        )
      else
        for (const { id } of unreachable)
          await this.repository.setWarned(id, unusedSince, clock())
    }
    if (problems.length > 0) throw new OutsideError(problems.join(". Also, "))
  }

  /** The date is written after the email left, so a failure starts nothing. */
  private async warnOne(
    { id, subject }: AccountLogin,
    unusedSince: Date,
    clock: () => Date,
  ): Promise<Outcome> {
    if (!(await this.repository.isUnused(id, unusedSince))) return "used"
    try {
      const address = await this.logins.readAddress(subject)
      if (!address) return "unreachable"
      await this.mail.send(address)
    } catch (error) {
      if (error instanceof LoginGone || error instanceof AddressRefused)
        return "unreachable"
      throw error
    }
    await this.repository.setWarned(id, unusedSince, clock())
    return "sent"
  }

  /**
   * Why these accounts may be fine, and the login server the wrong one, or an
   * old copy. Null: nothing says so. A login that is missing erases an account
   * 30 days later, so there must be few, and the person who came last must
   * still be there.
   */
  private async findDoubt(
    issuer: string,
    unreachable: readonly AccountLogin[],
  ): Promise<string | null> {
    if (unreachable.length > MAX_UNREACHABLE)
      return `more than ${MAX_UNREACHABLE} in one run`
    const other = await this.repository.findLastUsed(
      issuer,
      unreachable.map(({ id }) => id),
    )
    if (!other)
      return "no other account can show that the login server is right"
    try {
      await this.logins.readAddress(other.subject)
      return null
    } catch (error) {
      return `the login of the account used last cannot be read: ${describeSafely(error)}`
    }
  }
}
