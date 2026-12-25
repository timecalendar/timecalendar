import type { Dexie } from "dexie"
import { openDatabase, tableAccess } from "../../calendar/store/localDatabase"
import {
  ACCOUNT_TABLES,
  type AccountRows,
  type RecordRow,
  tableOf,
} from "./accountRows"

// Like in `localDatabase.ts`, a change of the version makes every tab with older code
// read-only, and a later version never removes a table.

const SCHEMA_VERSION = 2

const defineAccount = (db: Dexie) => {
  db.version(1).stores({
    calendar: "key",
    subject: "key",
    classMark: "key",
    personalEvent: "key",
    task: "key",
    otherKinds: "key",
    queue: "id",
    state: "key",
    downloaded: "key",
    offers: "key",
    aside: "key",
    timetables: "token",
    meta: "key",
  })
  // The version before kept the marks as a kind that it did not know. They move whole.
  // The edits that wait name a kind and a record, not a table: they stay as they are.
  db.version(SCHEMA_VERSION)
    .stores({ dateMark: "key" })
    .upgrade(async (transaction) => {
      const { all, save } = tableAccess<AccountRows>(transaction)
      const marks = (await all("otherKinds")).filter(
        ({ kind }) => tableOf(kind) === "dateMark",
      )
      await save(
        new Map<"dateMark" | "otherKinds", Map<string, RecordRow | null>>([
          ["dateMark", new Map(marks.map((row) => [row.key, row]))],
          ["otherKinds", new Map(marks.map(({ key }) => [key, null]))],
        ]),
      )
    })
}

/**
 * Opens the database of an account, apart from this browser's own data, which
 * stays as it is until the student signs out.
 */
export const openAccountDatabase = (
  name: string,
  onOutdated: () => void,
  onDeleted: () => void,
) =>
  openDatabase<AccountRows>(
    {
      name,
      version: SCHEMA_VERSION,
      tables: ACCOUNT_TABLES,
      define: defineAccount,
    },
    onOutdated,
    onDeleted,
  )
