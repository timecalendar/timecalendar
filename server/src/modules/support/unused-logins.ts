import { RETENTION_UNUSED_LOGINS_DAYS } from "config/constants"
import { LoginAdmin } from "modules/account/deletion/outside/login-admin"
import { AccountDeletionRepository } from "modules/account/deletion/repositories/account-deletion.repository"
import { UnusedLoginsService } from "modules/account/deletion/services/unused-logins.service"
import type { SupportCommand } from "modules/support/support-command"
import { SupportError } from "modules/support/support-error"

export const unusedLogins: SupportCommand = {
  help: "after a restore: counts the logins that the job of unused logins would erase, and erases none",
  needs: [],
  run: async ({ dataSource, settings, print }) => {
    const admin = new LoginAdmin(settings)
    if (admin.issuer === null)
      throw new SupportError("The login server is not configured here")
    const { unused, logins, accounts } = await new UnusedLoginsService(
      new AccountDeletionRepository(dataSource),
      admin,
      settings,
    ).findUnused(admin.issuer)
    print(`Logins: ${logins}`)
    print(`Accounts: ${accounts}`)
    print(
      `Logins older than ${RETENTION_UNUSED_LOGINS_DAYS} days without an account: ${unused.length}`,
    )
    if (unused.length === 0) return
    const [first, last] = [unused[0], unused[unused.length - 1]].map((login) =>
      login.createdAt.toISOString().slice(0, 10),
    )
    print(`They were created from ${first} to ${last}`)
  },
}
