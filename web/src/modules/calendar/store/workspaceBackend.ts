import type { WorkspaceRows, WorkspaceTable } from "./workspaceRows"

// Where the rows live: the browser's database (`localDatabase.ts`), or memory
// when the browser refuses one.

/** The rows to save, by table and key; `null` removes one. */
export type TableWrites = Map<WorkspaceTable, Map<string, object | null>>

/** The tables inside one transaction. */
export type TableAccess = {
  all: <T extends WorkspaceTable>(table: T) => Promise<WorkspaceRows[T][]>
  /**
   * The last thing a transaction does. Asks for every write at once: a page that
   * closes leaves all or nothing.
   */
  save: (writes: TableWrites) => Promise<void>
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
  const saved = new Map<WorkspaceTable, Map<string, object>>()
  const watchers = new Set<{ table: WorkspaceTable; notify: () => void }>()
  let previous: Promise<unknown> = Promise.resolve()

  const rowsOf = <T extends WorkspaceTable>(table: T) =>
    [...(saved.get(table)?.values() ?? [])] as WorkspaceRows[T][]

  const tables: TableAccess = {
    all: (table) => Promise.resolve(rowsOf(table)),
    save: (writes) => {
      for (const [table, rows] of writes) {
        const next = saved.get(table) ?? new Map<string, object>()
        for (const [key, row] of rows) {
          if (row) next.set(key, row)
          else next.delete(key)
        }
        saved.set(table, next)
      }
      for (const { table, notify } of watchers) if (writes.has(table)) notify()
      return Promise.resolve()
    },
  }

  return {
    transaction: (work) => {
      const next = previous.then(() => work(tables))
      previous = next.catch(() => undefined)
      return next
    },
    watch: (table, onRows) => {
      const watcher = { table, notify: () => onRows(rowsOf(table)) }
      watchers.add(watcher)
      watcher.notify()
      return () => watchers.delete(watcher)
    },
    close: () => watchers.clear(),
  }
}
