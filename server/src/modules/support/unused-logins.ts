import { RETENTION_UNUSED_LOGINS_DAYS } from "config/constants"
import { LoginAdmin } from "modules/account/deletion/outside/login-admin"
import { AccountDeletionRepository } from "modules/account/deletion/repositories/account-deletion.repository"
import { UnusedLoginsService } from "modules/account/deletion/services/unused-logins.service"
import type { SupportCommand } from "modules/support/support-command"
import { SupportError } from "modules/support/support-error"

export const unusedLogins: SupportCommand = {
  help: "after a restore: counts the logins without an account, and erases none",
  needs: [],
  run: async ({ dataSource, settings, print }) => {
    const admin = new LoginAdmin(settings)
    if (admin.issuer === null)
      throw new SupportError("The login server is not configured here")
    const { withoutAccount, unused, logins, accounts } =
      await new UnusedLoginsService(
        new AccountDeletionRepository(dataSource),
        admin,
        settings,
      ).findUnused(admin.issuer)
    print(`Logins: ${logins}`)
    print(`Accounts: ${accounts}`)
    print(`Logins without an account: ${withoutAccount.length}`)
    // A recent one waits for its 30 days, then the job erases it too.
    print(
      `Of these, older than ${RETENTION_UNUSED_LOGINS_DAYS} days, which the job would erase now: ${unused.length}`,
    )
    // The job refuses to run then, for the same reason.
    if (logins === 0 || accounts === 0)
      throw new SupportError(
        "The login server lists nobody, or this database has no account. These counts prove nothing.",
      )
    if (withoutAccount.length === 0) return
    const [first, last] = [
      withoutAccount[0],
      withoutAccount[withoutAccount.length - 1],
    ].map((login) => login.createdAt.toISOString().slice(0, 10))
    print(`They were created from ${first} to ${last}`)
  },
}
