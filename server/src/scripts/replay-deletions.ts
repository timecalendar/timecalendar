/**
 * Deletes again, on a restored database, the accounts that were deleted after
 * its copy was made. See server/README.md. Run it before the server opens.
 *
 * It counts and changes nothing without `--apply`. It prints counts only.
 */

import { dataSourceOptions } from "data-source"
import { deletionSettingsFromEnv } from "modules/account/deletion/deletion-settings"
import { DeletionRecords } from "modules/account/deletion/outside/deletion-records"
import { describeSafely } from "modules/account/deletion/outside/outside-error"
import { AccountDeletionRepository } from "modules/account/deletion/repositories/account-deletion.repository"
import { DataSource } from "typeorm"

export interface ReplayCounts {
  records: number
  /** Accounts of the restored copy that are deleted again. */
  accounts: number
  /** Deletions the copy does not know, so that a late device still learns them. */
  remembered: number
}

export const replayDeletions = async (
  repository: AccountDeletionRepository,
  storage: Pick<DeletionRecords, "readAll" | "hash">,
  { apply }: { apply: boolean },
): Promise<ReplayCounts> => {
  const records = await storage.readAll()
  const byAccount = new Map(records.map((record) => [record.account, record]))
  const byPerson = new Map(
    records.flatMap((record) =>
      record.person ? [[record.person, record] as const] : [],
    ),
  )

  const toDelete = (await repository.findAllAccounts()).flatMap((account) => {
    const record =
      byAccount.get(account.id) ?? byPerson.get(storage.hash(account))
    // An account started after that deletion is another one.
    const isLater =
      record !== undefined &&
      record.account !== account.id &&
      account.createdAt > record.closedAt
    return record && !isLater ? [{ account, record }] : []
  })
  const known = new Set([
    ...(await repository.findAllClosedIds()),
    ...toDelete.map(({ account }) => account.id),
  ])
  const unknown = records.filter(({ account }) => !known.has(account))

  if (apply) {
    // With the person, so the job erases the login too if it was restored.
    for (const { account, record } of toDelete)
      await repository.close(account, ({ id }) => id === account.id, {
        closedAt: record.closedAt,
        recordWrittenAt: new Date(),
      })
    for (const { account, closedAt } of unknown)
      await repository.rememberClosed(account, closedAt)
  }
  return {
    records: records.length,
    accounts: toDelete.length,
    remembered: unknown.length,
  }
}

const main = async () => {
  const options = process.argv.slice(2)
  if (options.some((option) => option !== "--apply"))
    throw new Error("The only option is --apply")
  const apply = options.includes("--apply")
  const storage = new DeletionRecords(deletionSettingsFromEnv())
  if (!storage.isConfigured)
    throw new Error(
      "DELETION_RECORD_S3_URL or ACCOUNT_DELETION_HASH_KEY is absent or unreadable",
    )
  const dataSource = await new DataSource({
    ...dataSourceOptions,
    logging: false,
  }).initialize()
  try {
    const { records, accounts, remembered } = await replayDeletions(
      new AccountDeletionRepository(dataSource),
      storage,
      { apply },
    )
    console.log(`Deletion records: ${records}`)
    console.log(`Accounts ${apply ? "" : "to be "}deleted again: ${accounts}`)
    console.log(`Deletions ${apply ? "" : "to be "}remembered: ${remembered}`)
    if (!apply) console.log("Nothing was changed. Add --apply to do it.")
  } finally {
    await dataSource.destroy()
  }
}

if (require.main === module) {
  main().catch((error: unknown) => {
    // An error of the database holds the parameters of its query.
    console.error(
      error instanceof Error && error.constructor === Error
        ? error.message
        : describeSafely(error),
    )
    process.exitCode = 1
  })
}
