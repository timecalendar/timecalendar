import { AccountDeletionRepository } from "modules/account/deletion/repositories/account-deletion.repository"
import { describeDatabase } from "modules/support/describe-database"
import type { SupportCommand } from "modules/support/support-command"
import { SupportError } from "modules/support/support-error"

/** With the number: a sentence kept from another day does nothing. */
const sentenceFor = (count: number) =>
  `Forget the dates of ${count} unused accounts`

export const forgetWarnings: SupportCommand = {
  help: "when the job of the unused accounts started 30 days by mistake: forgets every such date, so that they start again. Stop both jobs first",
  needs: [],
  takes: ["confirm"],
  run: async ({ dataSource, print }, { confirm }) => {
    const repository = new AccountDeletionRepository(dataSource)
    const count = await repository.countWarnings()
    if (confirm === undefined) {
      for (const line of await describeDatabase(dataSource)) print(line)
      print(`Unused accounts whose last 30 days started: ${count}`)
      if (count === 0) {
        print("There is nothing to forget.")
        return
      }
      print(
        "Forgets all these dates. No account is deleted for them, and the job starts 30 new days at its next run.",
      )
      print("Who already had the email receives it again.")
      print(
        "Empty UNUSED_ACCOUNTS_CRON and UNUSED_LOGINS_CRON first, and start the server again: else a job may delete an account or a login, or write dates again.",
      )
      print("Nothing was changed. To do it, add:")
      print(`--confirm "${sentenceFor(count)}"`)
      return
    }
    if (confirm !== sentenceFor(count))
      throw new SupportError(
        "This is not the sentence to type back, or the number has changed since. Run the command without --confirm to get it. Nothing was changed.",
      )
    print(`Dates forgotten: ${await repository.forgetWarnings()}`)
  },
}
