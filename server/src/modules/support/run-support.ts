import { parseArgs } from "node:util"
import { isUUID } from "class-validator"
import { block, unblock } from "modules/support/block"
import { bringBack } from "modules/support/bring-back"
import { copyData } from "modules/support/data-copy"
import {
  deleteAccount,
  finishDeletion,
  finishDeletions,
} from "modules/support/delete-account"
import { deletedItems } from "modules/support/deleted-items"
import { forgetWarnings } from "modules/support/forget-warnings"
import { lookUp } from "modules/support/look-up"
import { newEpoch } from "modules/support/new-epoch"
import { safeguards } from "modules/support/safeguards"
import type {
  SupportCommand,
  SupportOptions,
  SupportTools,
} from "modules/support/support-command"
import { unusedLogins } from "modules/support/unused-logins"
import { describeForSupport, SupportError } from "modules/support/support-error"

export const SUPPORT_COMMANDS: ReadonlyMap<string, SupportCommand> = new Map([
  ["look-up", lookUp],
  ["block", block],
  ["unblock", unblock],
  ["delete", deleteAccount],
  ["finish-deletion", finishDeletion],
  ["finish-deletions", finishDeletions],
  ["deleted-items", deletedItems],
  ["bring-back", bringBack],
  ["copy-data", copyData],
  ["safeguards", safeguards],
  ["new-epoch", newEpoch],
  ["unused-logins", unusedLogins],
  ["forget-warnings", forgetWarnings],
])

const VALUES: Record<keyof SupportOptions, string> = {
  account: "ID",
  item: "REFERENCE",
  file: "PATH",
  confirm: "ID",
}

export const HELP = [
  "npm run support -- COMMAND [options]",
  "A command that changes something first says what it would do, and does it with --confirm.",
  ...[...SUPPORT_COMMANDS].map(([name, { help, needs, takes }]) =>
    [
      `  ${name}`,
      ...needs.map((option) => `--${option} ${VALUES[option]}`),
      ...(takes ?? []).map((option) => `[--${option}]`),
      `\n      ${help}`,
    ].join(" "),
  ),
]

/** Never says what it could not read: an address may have been typed there. */
const readArguments = (argv: readonly string[]) => {
  const [name = "", ...rest] = argv
  const command = SUPPORT_COMMANDS.get(name)
  if (!command) throw new SupportError("There is no such command. See --help.")
  const allowed = [...command.needs, ...(command.takes ?? [])]
  let options: SupportOptions
  try {
    options = parseArgs({
      args: rest,
      options: Object.fromEntries(
        allowed.map((option) => [
          option,
          { type: "string", multiple: option === "item" },
        ]),
      ),
    }).values
  } catch {
    throw new SupportError(
      `${name} takes only: ${allowed.map((option) => `--${option}`).join(", ") || "no option"}. An address goes to look-up, on standard input.`,
    )
  }
  const missing = command.needs.filter((option) => !options[option])
  if (missing.length > 0)
    throw new SupportError(
      `${name} needs ${missing.map((option) => `--${option}`).join(", ")}`,
    )
  if (options.account !== undefined) {
    if (!isUUID(options.account))
      throw new SupportError(
        "--account is the whole id that look-up gives, not a support code",
      )
    options.account = options.account.toLowerCase()
  }
  return { command, options }
}

/** Runs one command and returns the exit code. */
export const runSupport = async (
  argv: readonly string[],
  {
    connect,
    ...tools
  }: Omit<SupportTools, "dataSource"> & {
    connect: () => Promise<SupportTools["dataSource"]>
  },
): Promise<number> => {
  try {
    if (argv.length === 0 || argv.includes("--help")) {
      for (const line of HELP) tools.print(line)
      return argv.length === 0 ? 1 : 0
    }
    const { command, options } = readArguments(argv)
    const dataSource = await connect().catch(() => {
      throw new SupportError("The database cannot be reached")
    })
    await command.run({ ...tools, dataSource }, options)
    return 0
  } catch (error) {
    tools.print(describeForSupport(error))
    return 1
  }
}
