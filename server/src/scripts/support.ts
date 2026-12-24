/**
 * The commands of support for one account, and the one that follows a restore of
 * the database. See "Support" in modules/account/README.md.
 *
 * No command prints a text of a student, nor the address of a person.
 */

import { createInterface } from "node:readline/promises"
import { dataSourceOptions } from "data-source"
import { deletionSettingsFromEnv } from "modules/account/deletion/deletion-settings"
import { runSupport } from "modules/support/run-support"
import { DataSource } from "typeorm"

/** The first line of standard input. The question is shown to a person only. */
const readInput = async (): Promise<string> => {
  if (process.stdin.isTTY)
    process.stderr.write("Address, support code or id of the account: ")
  const input = createInterface({ input: process.stdin })
  try {
    for await (const line of input) return line
    return ""
  } finally {
    input.close()
  }
}

const main = async () => {
  // Without logging: a query repeats its parameters.
  const dataSource = new DataSource({ ...dataSourceOptions, logging: false })
  try {
    process.exitCode = await runSupport(process.argv.slice(2), {
      connect: () => dataSource.initialize(),
      settings: deletionSettingsFromEnv(),
      print: (line) => console.log(line),
      readInput,
    })
  } finally {
    if (dataSource.isInitialized) await dataSource.destroy()
  }
}

if (require.main === module) {
  main().catch(() => {
    console.error("Something failed")
    process.exitCode = 1
  })
}
