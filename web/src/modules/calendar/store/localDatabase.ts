import {
  Dexie,
  type ObservabilitySet,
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
      const requests: Promise<unknown>[] = []
      for (const [name, rows] of writes) {
        const kept: Rows[typeof name][] = []
        const removed: string[] = []
        for (const [key, row] of rows) {
          if (row !== null) kept.push(row as Rows[typeof name])
          else removed.push(key)
        }
        if (kept.length > 0) requests.push(table(name).bulkPut(kept))
        if (removed.length > 0) requests.push(table(name).bulkDelete(removed))
      }
      if (requests.length > 0) await Promise.all(requests)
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

  // Tracks mutatedParts objects from this backend's own transactions whose
  // watchers should skip a redundant same-tab re-read (other tabs still get
  // fresh mutatedParts over BroadcastChannel and re-read normally).
  const skipParts = new Map<string, WeakSet<ObservabilitySet>>()

  return {
    transaction: async (work, options) => {
      // Dexie never tries again after an opening that failed, for example while
      // the browser was still deleting the site data.
      if (!left) await db.open()
      const mode = options?.mode ?? "rw"
      const scope = options?.tables ? [...options.tables] : [...tables]
      const skipSelfWatch = options?.skipSelfWatch
      let abort = () => {}
      const run = db.transaction(mode, scope, async (transaction) => {
        if (mode === "rw") {
          // A browser can save half of what a closing page was writing.
          abort = () => transaction.abort()
          window.addEventListener("pagehide", abort)
        }
        // The connection of the transaction itself: nothing can have replaced
        // it since the check. Rows of the old shape never reach a newer schema.
        if (isNewer(transaction.idbtrans.db)) {
          onOutdated()
          throw new OutdatedPageError()
        }
        const result = await work(tableAccess<Rows>(transaction))
        if (mode === "rw" && skipSelfWatch && skipSelfWatch.length > 0) {
          const parts = (
            transaction.idbtrans as IDBTransaction & {
              mutatedParts?: ObservabilitySet
            }
          ).mutatedParts
          if (parts) {
            for (const tableName of skipSelfWatch) {
              let set = skipParts.get(tableName)
              if (!set) {
                set = new WeakSet()
                skipParts.set(tableName, set)
              }
              set.add(parts)
            }
          }
        }
        return result
      })
      return run.finally(() => {
        if (mode === "rw") window.removeEventListener("pagehide", abort)
      })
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
    watch: (name, onRows, onError, onRead, options) => {
      let isRead = Boolean(options?.skipInitial)
      let stopped = false
      let running = false
      let pending = false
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
      const trigger = () => {
        if (stopped) return
        if (running) {
          pending = true
          return
        }
        running = true
        pending = false
        onRead?.()
        void read(READ_ATTEMPTS)
          .then(
            (rows) => {
              if (stopped) return
              isRead = true
              onRows(rows as never[])
            },
            (error: unknown) => {
              if (stopped) return
              if (
                error instanceof Error &&
                (error.name === "DatabaseClosedError" ||
                  error.name === "AbortError")
              )
                return
              onError(error instanceof Error ? error : new Error(String(error)))
            },
          )
          .finally(() => {
            running = false
            if (pending && !stopped) trigger()
          })
      }
      const prefix = `idb://${databaseName}/${name}/`
      const onMutated = (parts: ObservabilitySet) => {
        if (stopped) return
        if (parts.all) {
          trigger()
          return
        }
        if (skipParts.get(name)?.has(parts)) return
        for (const key in parts) {
          if (key.startsWith(prefix)) {
            trigger()
            return
          }
        }
      }
      Dexie.on.storagemutated.subscribe(onMutated)
      if (!options?.skipInitial) queueMicrotask(trigger)
      return () => {
        stopped = true
        Dexie.on.storagemutated.unsubscribe(onMutated)
      }
    },
    close: leave,
  }
}
