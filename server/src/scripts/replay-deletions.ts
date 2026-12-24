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
import { describeDatabase } from "modules/support/describe-database"
import { DataSource } from "typeorm"

export interface ReplayCounts {
  records: number
  /** Deletions that the copy does not know, each one once. */
  missed: number
  /** Accounts of the copy that are deleted again. */
  accounts: number
  /** Among these accounts, those with another id than the one of the record. */
  foundByPerson: number
  /**
   * Records that cannot find an older account of the same person: their storage
   * came back too late. An account of the copy may then stay open.
   */
  withoutPerson: number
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
  const closed = new Set(await repository.findAllClosedIds())
  const missed = records.filter(({ account }) => !closed.has(account))

  if (apply) {
    // The copy was made between a deletion and its record. Written again, the
    // record would be kept 40 days more.
    for (const { id, recordWrittenAt } of await repository.findUnfinished())
      if (!recordWrittenAt && byAccount.has(id))
        await repository.setRecordWritten(id)
    // With the person, so the job erases the login too if it was restored.
    for (const { account, record } of toDelete)
      await repository.close(account, ({ id }) => id === account.id, {
        closedAt: record.closedAt,
        recordWrittenAt: new Date(),
      })
    // So that a late device still learns it. One that was just deleted is there.
    for (const { account, closedAt } of missed)
      await repository.rememberClosed(account, closedAt)
  }
  return {
    records: records.length,
    missed: missed.length,
    accounts: toDelete.length,
    foundByPerson: toDelete.filter(
      ({ account, record }) => account.id !== record.account,
    ).length,
    withoutPerson: records.filter(({ person }) => person === null).length,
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
    for (const line of await describeDatabase(dataSource)) console.log(line)
    const counts = await replayDeletions(
      new AccountDeletionRepository(dataSource),
      storage,
      { apply },
    )
    console.log(`Deletion records: ${counts.records}`)
    console.log(
      `Deletions that the database ${apply ? "missed" : "misses"}: ${counts.missed}`,
    )
    console.log(
      `Accounts ${apply ? "" : "to be "}deleted again: ${counts.accounts}`,
    )
    console.log(`Found by their person only: ${counts.foundByPerson}`)
    console.log(`Records without a person: ${counts.withoutPerson}`)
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
