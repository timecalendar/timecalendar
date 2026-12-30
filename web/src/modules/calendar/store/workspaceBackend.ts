import { ClosedCalendarError } from "./storeErrors"
import type { WorkspaceRows } from "./workspaceRows"

// Where the rows live: the browser's database (`localDatabase.ts`), or memory
// when the browser refuses one.

type TableOf<Rows> = keyof Rows & string

/** The rows to save, by table and key; `null` removes one. */
export type TableWrites<Rows = WorkspaceRows> = Map<
  TableOf<Rows>,
  Map<string, object | null>
>

/** One edit of a transaction. Only an account asks for them. */
export type WrittenEdit<Rows = WorkspaceRows> = {
  /** The rows as this edit leaves them: a later one can write them again. */
  writes: TableWrites<Rows>
  /** Every row written, in order. */
  order: readonly (readonly [table: TableOf<Rows>, key: string])[]
  /** Whether the device wrote this field by itself: nobody typed it now. */
  isRepair: (table: TableOf<Rows>, key: string, field: string) => boolean
}

/** Read-only access to the tables inside one transaction. */
export type ReadTableAccess<Rows = WorkspaceRows> = {
  all: <T extends TableOf<Rows>>(table: T) => Promise<Rows[T][]>
  /** Reads one row by its primary key. */
  get?: <T extends TableOf<Rows>>(
    table: T,
    key: string,
  ) => Promise<Rows[T] | undefined>
}

/** The tables inside one transaction. */
export type TableAccess<Rows = WorkspaceRows> = ReadTableAccess<Rows> & {
  /**
   * The fields that this row of `all` shows and that nobody saved, such as the tick of
   * a task that came without one. Ask after `all`. Only an account has some.
   */
  assumed?: (table: TableOf<Rows>, key: string) => readonly string[]
  /**
   * The last write of a transaction, which can only read after it. Asks for every write
   * at once: a page that closes leaves all or nothing. `writes` is the outcome, and
   * `edits` say how it came: without them, it is one edit.
   */
  save: (
    writes: TableWrites<Rows>,
    edits?: readonly WrittenEdit<Rows>[],
  ) => Promise<void>
}

export type TransactionOptions<Rows> = {
  /** Restricts the transaction lock to these tables (defaults to all tables). */
  tables?: readonly TableOf<Rows>[]
  /** `"r"` for read-only transactions, `"rw"` (default) for read-write. */
  mode?: "r" | "rw"
  /**
   * Tables whose watchers on this same backend instance should skip re-reading
   * after this transaction commits (cross-tab reactivity is still preserved).
   */
  skipSelfWatch?: readonly TableOf<Rows>[]
}

export type WatchOptions = {
  /** Skip the initial full-table read (caller already seeded rows). */
  skipInitial?: boolean
}

export type Backend<Rows> = {
  /**
   * Runs `work` alone: no other tab writes meanwhile, and all of it is saved or
   * nothing is. `work` must only wait for the tables it is given.
   */
  transaction: <R>(
    work: (tables: TableAccess<Rows>) => Promise<R>,
    options?: TransactionOptions<Rows>,
  ) => Promise<R>
  /**
   * Runs `work` without writing, locking only `tables` in read-only mode so
   * concurrent reads do not serialize behind write locks.
   */
  readTransaction?: <R>(
    tables: readonly TableOf<Rows>[],
    work: (tables: ReadTableAccess<Rows>) => Promise<R>,
  ) => Promise<R>
  /**
   * Calls back with a table's rows now, then after every change of any tab. `onRead` is
   * called when the read of these rows starts.
   */
  watch: <T extends TableOf<Rows>>(
    table: T,
    onRows: (rows: Rows[T][]) => void,
    onError: (error: Error) => void,
    onRead?: () => void,
    options?: WatchOptions,
  ) => () => void
  close: () => void
}

/** Uses `readTransaction` when the backend provides one, falling back to `transaction`. */
export const readTransactionOf = <Rows, R>(
  backend: Backend<Rows>,
  tables: readonly TableOf<Rows>[],
  work: (tables: ReadTableAccess<Rows>) => Promise<R>,
): Promise<R> =>
  backend.readTransaction
    ? backend.readTransaction(tables, work)
    : backend.transaction(work)

/** The workspace of this browser, or the one of an account (`modules/sync`). */
export type WorkspaceBackend = Backend<WorkspaceRows> & {
  /**
   * Set for an account. The old block then stays out, and a calendar has the
   * name that the student gave it, not the one of the server.
   */
  account?: {
    /** Nothing may be written in this browser, preferences included. */
    leavesNoTrace: boolean
    /**
     * Called when another page changed the account of this browser, and when
     * this one wakes: it shows nothing more once its own account is over.
     */
    check: () => unknown
  }
  /** Set for a page that shows no calendar at all. */
  isEmpty?: true
  /** Set for rows that this visit alone keeps, because the browser refuses. */
  storage?: "blocked"
  /** Called at the moment when the screens show it. */
  onShown?: () => void
}

/**
 * For a page that shows no calendar. What it still tries to save is refused.
 * `check` is that of `account`.
 */
export const createEmptyBackend = ({
  onShown,
  check = () => {},
}: {
  onShown?: () => void
  check?: () => unknown
} = {}): WorkspaceBackend => ({
  transaction: () => Promise.reject(new ClosedCalendarError()),
  readTransaction: () => Promise.reject(new ClosedCalendarError()),
  watch: () => () => {},
  close: () => {},
  account: { leavesNoTrace: true, check },
  isEmpty: true,
  onShown,
})

/** Rows kept for this visit only. */
export function createMemoryBackend<Rows = WorkspaceRows>(): Backend<Rows> {
  type Name = TableOf<Rows>
  const saved = new Map<Name, Map<string, object>>()
  const watchers = new Set<{ table: Name; notify: () => void }>()
  let previous: Promise<unknown> = Promise.resolve()

  const rowsOf = <T extends Name>(table: T) =>
    [...(saved.get(table)?.values() ?? [])] as Rows[T][]

  const readTables: ReadTableAccess<Rows> = {
    all: (table) => Promise.resolve(rowsOf(table)),
    get: (table, key) =>
      Promise.resolve(
        saved.get(table)?.get(key) as Rows[typeof table] | undefined,
      ),
  }

  const tables: TableAccess<Rows> = {
    ...readTables,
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
    readTransaction: (_tables, work) => {
      const next = previous.then(() => work(readTables))
      previous = next.catch(() => undefined)
      return next
    },
    watch: (table, onRows, _onError, onRead, options) => {
      const notify = () => {
        onRead?.()
        onRows(rowsOf(table))
      }
      const watcher = { table, notify }
      watchers.add(watcher)
      if (!options?.skipInitial) watcher.notify()
      return () => watchers.delete(watcher)
    },
    close: () => watchers.clear(),
  }
}
