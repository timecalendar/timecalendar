import {
  Dexie,
  liveQuery,
  type PromiseExtended,
  type Table,
  type Transaction,
} from "dexie"
import { copyCutSubjects } from "./cutSubjects"
import { OutdatedPageError } from "./storeErrors"
import type { Backend, ReadTableAccess, TableAccess } from "./workspaceBackend"
import { WORKSPACE_TABLES, type WorkspaceRows } from "./workspaceRows"

// The only file that knows Dexie. A change of `SCHEMA_VERSION` makes every tab
// still running older code read-only until it is reloaded. A later version may
// add tables, never remove one: older code would create it again.

export const DATABASE_NAME = "tc-local"
const SCHEMA_VERSION = 3

/** A database of rows: this browser's own, or the one of an account. */
export type DatabaseShape<Rows> = {
  name: string
  version: number
  tables: readonly (keyof Rows & string)[]
  define: (db: Dexie) => void
}

const defineLocal = (db: Dexie) => {
  db.version(1).stores({
    calendars: "id, &token",
    subjects: "key",
    classMarks: "key",
    timetables: "token",
    meta: "key",
    // Still empty. Here already so that adding the screens does not change the
    // version, which would ask every open tab to reload.
    personalEvents: "id",
    tasks: "id",
  })
  // The key of a long title is no longer the one of its cut title: a tab with
  // the older code must not write under that key any more. The browser saves all
  // of this with the new version number, or nothing.
  db.version(2).upgrade(async (transaction) => {
    const { all, save } = tableAccess<WorkspaceRows>(transaction)
    const copies = await copyCutSubjects(await all("timetables"), () =>
      all("subjects"),
    )
    await save(
      new Map([["subjects", new Map(copies.map((row) => [row.key, row]))]]),
    )
  })
  db.version(SCHEMA_VERSION).stores({ dateMarks: "id" })
}

// Tables of the transaction itself. With those of `db`, Dexie would have to
// guess which transaction is running, and can guess wrong between two of them.
const readTableAccess = <Rows>(
  transaction: Transaction,
): ReadTableAccess<Rows> => {
  const table = <T extends keyof Rows & string>(name: T) =>
    transaction.table(name) as Table<Rows[T], string>
  return {
    all: async (name) => table(name).toArray(),
    get: async (name, key) => table(name).get(key),
  }
}

export const tableAccess = <Rows>(
  transaction: Transaction,
): TableAccess<Rows> => {
  const table = <T extends keyof Rows & string>(name: T) =>
    transaction.table(name) as Table<Rows[T], string>
  return {
    ...readTableAccess<Rows>(transaction),
    save: async (writes) => {
      const requests = [...writes].flatMap(([name, rows]) => {
        const kept = [...rows.values()].filter((row) => row !== null)
        const removed = [...rows].flatMap(([key, row]) => (row ? [] : [key]))
        return [
          table(name).bulkPut(kept as Rows[typeof name][]),
          table(name).bulkDelete(removed),
        ]
      })
      await Promise.all(requests)
    },
  }
}

const READ_ATTEMPTS = 4
const pause = (milliseconds: number) =>
  new Dexie.Promise<void>((resolve) => {
    setTimeout(resolve, milliseconds)
  })

/** Opens this browser's own database (`openDatabase`). */
export const openLocalDatabase = (onOutdated: () => void) =>
  openDatabase<WorkspaceRows>(
    {
      name: DATABASE_NAME,
      version: SCHEMA_VERSION,
      tables: WORKSPACE_TABLES,
      define: defineLocal,
    },
    onOutdated,
  )

/**
 * Opens a database; rejects when the browser refuses. `onOutdated` is called
 * once this page's code is older than the database, and `onDeleted` when another
 * tab deletes it: nothing can be written from here any more.
 */
export async function openDatabase<Rows>(
  { name: databaseName, version, tables, define }: DatabaseShape<Rows>,
  onOutdated: () => void,
  onDeleted = onOutdated,
): Promise<Backend<Rows>> {
  // The screens keep their own copy in memory: a second one would only cost.
  const db = new Dexie(databaseName, { cache: "disabled" })
  define(db)
  // Dexie multiplies its versions by ten in the browser's database.
  const isNewer = (database: IDBDatabase) => database.version > version * 10
  let left = false
  const leave = () => {
    left = true
    // Without this option Dexie opens the new database again by itself.
    db.close({ disableAutoOpen: true })
  }
  db.on("versionchange", ({ newVersion }) => {
    leave()
    if (newVersion === null) onDeleted()
    else onOutdated()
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
      let abort = () => {}
      const run = db.transaction("rw", [...tables], (transaction) => {
        // A browser can save half of what a closing page was writing.
        abort = () => transaction.abort()
        window.addEventListener("pagehide", abort)
        // The connection of the transaction itself: nothing can have replaced
        // it since the check. Rows of the old shape never reach a newer schema.
        if (isNewer(transaction.idbtrans.db)) {
          onOutdated()
          throw new OutdatedPageError()
        }
        return work(tableAccess<Rows>(transaction))
      })
      return run.finally(() => window.removeEventListener("pagehide", abort))
    },
    readTransaction: async (readTables, work) => {
      if (!left) await db.open()
      return db.transaction("r", [...readTables], (transaction) => {
        if (isNewer(transaction.idbtrans.db)) {
          onOutdated()
          throw new OutdatedPageError()
        }
        return work(readTableAccess<Rows>(transaction))
      })
    },
    watch: (name, onRows, onError, onRead) => {
      let isRead = false
      const notRead = (inner: unknown) =>
        Object.assign(new Error("Not read"), { inner })
      const read = (attempts: number): PromiseExtended<unknown[]> =>
        db
          .table(name)
          .toArray()
          .catch((error: unknown) => {
            // Dexie says nothing of a read that was aborted, or whose database
            // was closed: the screens would keep what was there before, and an
            // opening would wait for ever.
            if (left) throw isRead ? error : notRead(error)
            if (attempts === 1) throw notRead(error)
            return pause(100)
              .then(() => (left ? undefined : db.open()))
              .catch(() => undefined)
              .then(() => read(attempts - 1))
          })
      const subscription = liveQuery(() => {
        onRead?.()
        return read(READ_ATTEMPTS) as PromiseExtended<never[]>
      }).subscribe({
        next: (rows) => {
          isRead = true
          onRows(rows)
        },
        error: onError,
      })
      return () => subscription.unsubscribe()
    },
    close: leave,
  }
}
