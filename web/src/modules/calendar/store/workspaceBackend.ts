import {
  TABLE_KEYS,
  type WorkspaceRows,
  type WorkspaceTable,
} from "./workspaceRows"

// Where the rows live: the browser's database (`localDatabase.ts`), or memory
// when the browser refuses one.

/** The tables inside one transaction. */
export type TableAccess = {
  get: <T extends WorkspaceTable>(
    table: T,
    key: string,
  ) => Promise<WorkspaceRows[T] | undefined>
  all: <T extends WorkspaceTable>(table: T) => Promise<WorkspaceRows[T][]>
  put: <T extends WorkspaceTable>(
    table: T,
    row: WorkspaceRows[T],
  ) => Promise<void>
  /** Changes these fields only; `undefined` removes one. */
  update: <T extends WorkspaceTable>(
    table: T,
    key: string,
    fields: Partial<WorkspaceRows[T]>,
  ) => Promise<void>
  remove: (table: WorkspaceTable, key: string) => Promise<void>
}

export type WorkspaceBackend = {
  /**
   * Runs `work` alone: no other tab writes meanwhile, and all of it is saved or
   * nothing is. `work` must only wait for the tables it is given.
   */
  transaction: <R>(work: (tables: TableAccess) => Promise<R>) => Promise<R>
  /** Calls back with a table's rows now, then after every change of any tab. */
  watch: <T extends WorkspaceTable>(
    table: T,
    onRows: (rows: WorkspaceRows[T][]) => void,
    onError: (error: Error) => void,
  ) => () => void
  close: () => void
}

/** Rows kept for this visit only. */
export function createMemoryBackend(): WorkspaceBackend {
  type Tables = Record<WorkspaceTable, Map<string, object>>
  let saved: Tables = {
    calendars: new Map(),
    subjects: new Map(),
    classMarks: new Map(),
    timetables: new Map(),
    meta: new Map(),
  }
  const watchers = new Set<{
    table: WorkspaceTable
    notify: () => void
  }>()
  let previous: Promise<unknown> = Promise.resolve()

  const rowsOf = <T extends WorkspaceTable>(tables: Tables, table: T) =>
    [...tables[table].values()] as WorkspaceRows[T][]

  const run = async <R>(work: (tables: TableAccess) => Promise<R>) => {
    const draft: Partial<Tables> = {}
    const changed = (table: WorkspaceTable) =>
      (draft[table] ??= new Map(saved[table]))
    const current = (table: WorkspaceTable) => draft[table] ?? saved[table]
    const result = await work({
      get: (table, key) =>
        Promise.resolve(
          current(table).get(key) as WorkspaceRows[typeof table] | undefined,
        ),
      all: (table) => Promise.resolve(rowsOf({ ...saved, ...draft }, table)),
      put: (table, row) => {
        const key = (row as Record<string, unknown>)[TABLE_KEYS[table]]
        changed(table).set(key as string, row)
        return Promise.resolve()
      },
      update: (table, key, fields) => {
        const row = current(table).get(key)
        if (!row) return Promise.resolve()
        const next: Record<string, unknown> = { ...row, ...fields }
        for (const [name, value] of Object.entries(fields)) {
          if (value === undefined) delete next[name]
        }
        changed(table).set(key, next)
        return Promise.resolve()
      },
      remove: (table, key) => {
        changed(table).delete(key)
        return Promise.resolve()
      },
    })
    saved = { ...saved, ...draft }
    for (const watcher of watchers) {
      if (draft[watcher.table]) watcher.notify()
    }
    return result
  }

  return {
    transaction: (work) => {
      const next = previous.then(() => run(work))
      previous = next.catch(() => undefined)
      return next
    },
    watch: (table, onRows) => {
      const watcher = { table, notify: () => onRows(rowsOf(saved, table)) }
      watchers.add(watcher)
      watcher.notify()
      return () => watchers.delete(watcher)
    },
    close: () => watchers.clear(),
  }
}
