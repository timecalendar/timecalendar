import { Inject, Injectable, Logger } from "@nestjs/common"
import { RETENTION_UNUSED_LOGINS_DAYS } from "config/constants"
import { subDays } from "date-fns"
import {
  DELETION_SETTINGS,
  type DeletionSettings,
} from "modules/account/deletion/deletion-settings"
import { LoginAdmin } from "modules/account/deletion/outside/login-admin"
import { OutsideError } from "modules/account/deletion/outside/outside-error"
import { AccountDeletionRepository } from "modules/account/deletion/repositories/account-deletion.repository"

/** In one run. A mistake then stays small enough to see and stop. */
export const UNUSED_LOGINS_LIMIT = 100

/**
 * Erases the logins that never started an account (D04). A wrong answer would
 * erase the login of a real student, so any doubt stops the run: an error, a
 * login server that lists nobody, a database without a single account.
 */
@Injectable()
export class UnusedLoginsService {
  private readonly logger = new Logger(UnusedLoginsService.name)

  constructor(
    private readonly repository: AccountDeletionRepository,
    private readonly logins: LoginAdmin,
    @Inject(DELETION_SETTINGS) private readonly settings: DeletionSettings,
  ) {}

  async run(now = new Date()): Promise<void> {
    const { issuer } = this.logins
    if (!issuer) return
    const { unused, logins, accounts } = await this.findUnused(issuer, now)
    if (logins === 0 || accounts === 0) {
      // A new environment, or the wrong database beside this login server.
      this.logger.warn(
        `No login is erased: ${logins} logins and ${accounts} accounts`,
      )
      return
    }
    if (unused.length === 0) return
    this.logger.log(
      `${unused.length} logins of ${logins} have no account, at most ${UNUSED_LOGINS_LIMIT} are erased now`,
    )

    let erased = 0
    try {
      for (const { subject } of unused.slice(0, UNUSED_LOGINS_LIMIT))
        // Looks again, under a lock: an account may have started since the count.
        if (
          await this.repository.eraseUnusedLogin({ issuer, subject }, () =>
            this.logins.eraseLogin(subject),
          )
        )
          erased += 1
    } finally {
      this.logger.log(`${erased} logins without an account erased`)
    }
  }

  /**
   * The logins without an account, and those a run would erase, the oldest
   * first. For support: it only reads.
   */
  async findUnused(issuer: string, now = new Date()) {
    const { keptLogins } = this.settings
    if (!keptLogins)
      throw new OutsideError(
        "ACCOUNT_KEPT_LOGINS holds something else than ids",
      )
    const all = await this.logins.listLogins()
    const { open, closed } = await this.repository.findKnownSubjects(issuer)
    const known = new Set([...keptLogins, ...open, ...closed])
    const before = subDays(now, RETENTION_UNUSED_LOGINS_DAYS)
    const withoutAccount = all
      .filter(({ subject }) => !known.has(subject))
      .sort((one, other) => +one.createdAt - +other.createdAt)
    return {
      withoutAccount,
      unused: withoutAccount.filter(({ createdAt }) => createdAt <= before),
      logins: all.length,
      accounts: open.length,
    }
  }
}
