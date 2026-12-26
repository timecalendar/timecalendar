import { join } from "node:path"

import writePaths from "@/db/write-paths.json"

import type { NodeExpoDatabase } from "./node-expo-sqlite"

// Triggers that see every write to a table an account carries, whatever made it:
// Drizzle, SQL, or a cascade. One that comes from the app, outside the functions of
// write-records.ts, fails its test, unless its path is still in write-paths.json. The
// rows a test puts there itself are its own business.

const TABLES = [
  "personal_events",
  "checklist_items",
  "user_calendars",
  "subject_overrides",
  "class_marks",
  "date_marks",
]

/** The files that may write these tables. */
export const WRITERS: ReadonlySet<string> = new Set([
  "src/db/write-records.ts",
  "src/db/reset.ts",
  // What the account decided: it has it already.
  "src/db/sync-operations.ts",
])

const ROOT = `${join(__dirname, "..", "..")}/`
const DRIVER = "src/test-support/node-expo-sqlite.ts"
const GUARD = "src/test-support/write-guard.ts"
/** It runs what a writer gives it, so the one that called it counts. */
const STATEMENTS = "src/db/statements.ts"
const PATHS: readonly { file: string; function: string }[] = writePaths
const LISTED = new Set(PATHS.map((path) => `${path.file} ${path.function}`))
const found = new Set<string>()

/** The calls that led here, the closest first, those of the project only. */
function callers(): { file: string; name: string }[] {
  const { prepareStackTrace, stackTraceLimit } = Error
  Error.stackTraceLimit = 100
  Error.prepareStackTrace = (_, sites) => sites
  const sites = new Error().stack as unknown as NodeJS.CallSite[]
  Error.prepareStackTrace = prepareStackTrace
  Error.stackTraceLimit = stackTraceLimit
  return sites.flatMap((site) => {
    const file = site.getFileName()?.replace(ROOT, "") ?? ""
    return file.startsWith("src/") &&
      ![DRIVER, GUARD, STATEMENTS].includes(file)
      ? [{ file, name: site.getFunctionName() ?? "" }]
      : []
  })
}

function check(table: string): void {
  const calls = callers()
  const file = calls[0]?.file
  if (file === undefined) {
    // An awaited write runs later, when the function that made it has left the stack.
    // Neither the two functions nor a test awaits one.
    found.add(`? ? ${table}`)
    return
  }
  if (WRITERS.has(file) || /\.test\.tsx?$|^src\/test-support\//u.test(file))
    return
  const names = calls.flatMap((call) =>
    call.file === file && call.name !== "" ? [call.name] : [],
  )
  if (!names.some((name) => LISTED.has(`${file} ${name}`)))
    found.add(`${file} ${names[0] ?? "?"} ${table}`)
}

/** Watches the tables that the database has: an older build lacks some. */
export function watchWrites({ sqlite }: NodeExpoDatabase): void {
  sqlite.function("check_write", (table) => {
    check(String(table))
    return null
  })
  const isThere = sqlite.prepare("SELECT 1 FROM sqlite_master WHERE name = ?")
  for (const table of TABLES) {
    if (isThere.get(table) === undefined) continue
    for (const action of ["INSERT", "UPDATE", "DELETE"])
      sqlite.exec(
        `CREATE TEMP TRIGGER IF NOT EXISTS watch_${table}_${action}
         AFTER ${action} ON main.${table} BEGIN SELECT check_write('${table}'); END`,
      )
  }
}

/** The writes found since the last call, as "file function table", "?" when unknown. */
export function takeUnlistedWrites(): string[] {
  const writes = [...found]
  found.clear()
  return writes
}

afterEach(() => {
  const writes = takeUnlistedWrites()
  if (writes.length > 0)
    throw new Error(
      `Written without writeStudentEdits or writeDeviceData:\n${writes.join("\n")}`,
    )
})
