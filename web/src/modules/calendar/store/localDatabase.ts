import { Dexie, liveQuery, type Table, type Transaction } from "dexie"
import { OutdatedPageError } from "./storeErrors"
import type { TableAccess, WorkspaceBackend } from "./workspaceBackend"
import type { WorkspaceRows, WorkspaceTable } from "./workspaceRows"

// The only file that knows Dexie. A change of `SCHEMA_VERSION` makes every tab
// still running older code read-only until it is reloaded. A later version may
// add tables, never remove one: older code would create it again.

export const DATABASE_NAME = "tc-local"
const SCHEMA_VERSION = 1
/** Dexie multiplies its versions by ten in the browser's database. */
const NATIVE_VERSION = SCHEMA_VERSION * 10

const TABLES: readonly WorkspaceTable[] = [
  "calendars",
  "subjects",
  "classMarks",
  "timetables",
  "meta",
]

type RowTable<T extends WorkspaceTable> = Table<WorkspaceRows[T], string>

const createDatabase = () => {
  // This store keeps its own copy in memory: a second one would only cost.
  const db = new Dexie(DATABASE_NAME, { cache: "disabled" })
  db.version(SCHEMA_VERSION).stores({
    calendars: "id, &token",
    subjects: "key",
    classMarks: "key",
    timetables: "token",
    meta: "key",
    // Still empty. Declared now so that adding the screens does not change the
    // version, which would ask every open tab to reload.
    personalEvents: "id",
    tasks: "id",
  })
  return db
}

// Tables of the transaction itself. With those of `db`, Dexie would have to
// guess which transaction is running, and can guess wrong between two of them.
const tableAccess = (transaction: Transaction): TableAccess => {
  const table = <T extends WorkspaceTable>(name: T) =>
    transaction.table(name) as RowTable<T>
  return {
    get: async (name, key) => table(name).get(key),
    all: async (name) => table(name).toArray(),
    put: async (name, row) => {
      await table(name).put(row)
    },
    update: async (name, key, fields) => {
      await table(name).update(key, fields as object)
    },
    remove: async (name, key) => {
      await table(name).delete(key)
    },
  }
}

const isNewer = (database: IDBDatabase) => database.version > NATIVE_VERSION

/**
 * Opens the browser's database; rejects when the browser refuses. `onOutdated`
 * is called once this page's code is older than the database, or when another
 * tab deletes it: nothing can be written from here any more.
 */
export async function openLocalDatabase(
  onOutdated: () => void,
): Promise<WorkspaceBackend> {
  const db = createDatabase()
  let left = false
  const leave = () => {
    left = true
    // Without this option Dexie opens the new database again by itself.
    db.close({ disableAutoOpen: true })
  }
  db.on("versionchange", () => {
    leave()
    onOutdated()
    return false
  })
  // Dexie does open it again when the browser closes the connection (cleared
  // site data, a lost connection). Meanwhile this page misses `versionchange`,
  // so every opening checks the version.
  db.on(
    "ready",
    () => {
      const connection = db.backendDB()
      if (isNewer(connection)) onOutdated()
      connection.addEventListener("close", () => {
        // Dexie has to notice the close first.
        queueMicrotask(() => {
          db.open().catch(() => undefined)
        })
      })
    },
    true,
  )
  await db.open()

  return {
    transaction: async (work) => {
      // Dexie never tries again after an opening that failed, for example while
      // the browser was still deleting the site data.
      if (!left) await db.open()
      return db.transaction("rw", TABLES as string[], (transaction) => {
        // The connection of the transaction itself: nothing can have replaced
        // it since the check. Rows of the old shape never reach a newer schema.
        if (isNewer(transaction.idbtrans.db)) {
          onOutdated()
          throw new OutdatedPageError()
        }
        return work(tableAccess(transaction))
      })
    },
    watch: (name, onRows, onError) => {
      const subscription = liveQuery(() =>
        (db.table(name) as RowTable<typeof name>).toArray(),
      ).subscribe({ next: onRows, error: onError })
      return () => subscription.unsubscribe()
    },
    close: leave,
  }
}
