/** Everything that this site keeps in the browser, as one text to compare. */
export async function readBrowserStorage(): Promise<string> {
  const texts = (storage: Storage) =>
    Object.keys(storage)
      .toSorted()
      .map((key) => [key, storage.getItem(key)])
  const databases = await indexedDB.databases()
  const rows = await Promise.all(
    databases.map(async ({ name, version }) => {
      const database = await open(name!)
      const stores = [...database.objectStoreNames]
      const found = await Promise.all(
        stores.map(async (store) => [store, await readAll(database, store)]),
      )
      database.close()
      return [name, version, found] as const
    }),
  )
  return JSON.stringify({
    local: texts(localStorage),
    session: texts(sessionStorage),
    cookies: document.cookie,
    databases: rows.toSorted(([a], [b]) => (a! < b! ? -1 : 1)),
  })
}

const resultOf = <T>(request: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    request.addEventListener("success", () => resolve(request.result))
    request.addEventListener("error", () => reject(new Error("Not read")))
  })
const open = (name: string) => resultOf(indexedDB.open(name))
const readAll = (database: IDBDatabase, store: string) =>
  resultOf(
    database.transaction(store).objectStore(store).getAll() as IDBRequest<
      unknown[]
    >,
  )
