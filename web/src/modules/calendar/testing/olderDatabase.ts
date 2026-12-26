// The databases as an older version of the website made them, without its code.

/** The key of each table, by the version of the website, times 10 as Dexie counts. */
type Tables = Readonly<Record<string, string>>

export const LOCAL_TABLES: Tables = {
  calendars: "id",
  subjects: "key",
  classMarks: "key",
  timetables: "token",
  meta: "key",
  personalEvents: "id",
  tasks: "id",
}

export const ACCOUNT_TABLES_1: Tables = {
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
}

/** Opens a database at a version, and makes it when there is none. */
export const openOlder = (name: string, version: number, tables: Tables) =>
  new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(name, version)
    request.onupgradeneeded = () => {
      for (const [table, keyPath] of Object.entries(tables)) {
        const store = request.result.createObjectStore(table, { keyPath })
        if (table === "calendars")
          store.createIndex("token", "token", { unique: true })
      }
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(new Error("Not opened"))
  })

export type RowsByTable = Readonly<Record<string, readonly object[]>>

export const putOlder = (database: IDBDatabase, rows: RowsByTable) =>
  new Promise<void>((resolve, reject) => {
    const transaction = database.transaction(Object.keys(rows), "readwrite")
    for (const [table, all] of Object.entries(rows))
      for (const row of all) transaction.objectStore(table).put(row)
    transaction.oncomplete = () => resolve()
    transaction.onabort = () => reject(new Error("Not written"))
  })
