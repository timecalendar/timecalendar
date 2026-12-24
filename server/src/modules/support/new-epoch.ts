import { randomBytes } from "node:crypto"
import { AccountDeletionRepository } from "modules/account/deletion/repositories/account-deletion.repository"
import { Account } from "modules/account/models/account.entity"
import { describeDatabase } from "modules/support/describe-database"
import type { SupportCommand } from "modules/support/support-command"
import { SupportError } from "modules/support/support-error"
import type { DataSource } from "typeorm"

const SENTENCE = "Give every account a new epoch, run"
const DAY = 24 * 60 * 60 * 1000

/** When the run was announced, and four random bytes: a run is for one restore. */
const RUN = /^(\d{4}-\d\d-\d\dT\d\d:\d\dZ)-[0-9a-f]{8}$/

const createRun = (now: Date): string =>
  `${now.toISOString().slice(0, 16)}Z-${randomBytes(4).toString("hex")}`

/** The run of a sentence typed back, not older than a day. */
const readRun = (sentence: string, now: Date): string => {
  const run = sentence.startsWith(`${SENTENCE} `)
    ? sentence.slice(SENTENCE.length + 1)
    : ""
  const announced = RUN.exec(run)?.[1]
  if (!announced)
    throw new SupportError(
      "This is not the sentence to type back. Nothing was changed.",
    )
  const age = now.getTime() - Date.parse(announced)
  if (!(age >= 0 && age <= DAY))
    throw new SupportError(
      "This sentence is older than a day. Run the command without --confirm to get another. Nothing was changed.",
    )
  return run
}

/**
 * The epoch that a run gives to one account: made from the run, this very
 * database and the account. The run repeated finds what it did, and a copy
 * restored elsewhere from the same backup gets other epochs.
 */
const EPOCH = `overlay(overlay(
    md5($1 || (SELECT oid FROM pg_database WHERE datname = current_database())::text || "id"::text)
  placing '4' from 13) placing '8' from 17)::uuid`

/**
 * One statement, so all accounts or none. The former epoch goes to the list of
 * restores with the counter at that moment (D11). An epoch of that list never
 * comes back, or a device that still has it would not notice the restore: the
 * sentence of an earlier run does nothing after a later one.
 */
export const startNewEpochs = async (
  { manager }: DataSource,
  run: string,
): Promise<number> => {
  const [, changed]: [unknown, number] = await manager.query(
    `UPDATE "account" SET
       "restores" = "restores" || jsonb_build_array(
         jsonb_build_object('epoch', "epoch", 'position', "version")),
       "epoch" = ${EPOCH}
     WHERE "epoch" <> ${EPOCH}
       AND NOT "restores" @> jsonb_build_array(jsonb_build_object('epoch', ${EPOCH}))`,
    [run],
  )
  return changed
}

export const newEpoch: SupportCommand = {
  help: "after a restore of the database and before students are let in: gives every account a new epoch",
  needs: [],
  takes: ["confirm"],
  run: async ({ dataSource, print }, { confirm }) => {
    const now = new Date()
    const accounts = await dataSource.manager.count(Account)
    if (confirm === undefined) {
      for (const line of await describeDatabase(dataSource)) print(line)
      print(`Gives a new epoch to all ${accounts} accounts of this database.`)
      print("Forgets the emails sent about unused accounts.")
      print(
        "Every device then downloads its account again and repairs it. Only after a restore, before students are let in.",
      )
      print("Nothing was changed. To do it, add within a day:")
      print(`--confirm "${SENTENCE} ${createRun(now)}"`)
      return
    }
    const run = readRun(confirm, now)
    // First: after a stop in between, the same sentence does both. A student may
    // have answered one of these emails after the copy was made.
    await new AccountDeletionRepository(dataSource).forgetWarnings()
    const changed = await startNewEpochs(dataSource, run)
    print(`Accounts with a new epoch: ${changed}`)
    print(`Accounts already done in this run: ${accounts - changed}`)
  },
}
