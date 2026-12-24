import type { DeletionSettings } from "modules/account/deletion/deletion-settings"
import { Account } from "modules/account/models/account.entity"
import { SupportError } from "modules/support/support-error"
import type { DataSource } from "typeorm"

/** What a command works with. */
export interface SupportTools {
  dataSource: DataSource
  settings: DeletionSettings
  print: (line: string) => void
  /** Standard input: an address never goes in the arguments of a command. */
  readInput: () => Promise<string>
}

/** The options as they were typed. The account is a whole id. */
export interface SupportOptions {
  account?: string
  confirm?: string
  item?: string[]
  file?: string
}

export interface SupportCommand {
  /** One line of the help. */
  help: string
  needs: readonly (keyof SupportOptions)[]
  /** Besides those it needs. */
  takes?: readonly (keyof SupportOptions)[]
  run: (tools: SupportTools, options: SupportOptions) => Promise<void>
}

/**
 * Whether to go on. Without `--confirm` it says what the command would do and
 * how to confirm it, and nothing is changed.
 */
export const isConfirmed = (
  { print }: SupportTools,
  { account, confirm }: SupportOptions,
  whatItDoes: readonly string[],
): boolean => {
  if (confirm !== undefined && confirm.toLowerCase() !== account)
    throw new SupportError(
      "--confirm and --account are not the same id. Nothing was changed.",
    )
  for (const line of whatItDoes) print(line)
  if (confirm !== undefined) return true
  print(`Nothing was changed. To do it, add: --confirm ${account}`)
  return false
}

export const findAccount = async (
  { dataSource }: Pick<SupportTools, "dataSource">,
  id: string,
): Promise<Account> => {
  const account = await dataSource.manager.findOneBy(Account, { id })
  if (!account) throw noAccount()
  return account
}

export const noAccount = () =>
  new SupportError(
    "No account has this id. Look it up: it may have been deleted.",
  )
