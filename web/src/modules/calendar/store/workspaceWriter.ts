import type { TableAccess, WorkspaceBackend } from "./workspaceBackend"
import {
  TABLE_KEYS,
  type ItemTable,
  type SupportTable,
  type WorkspaceRows,
} from "./workspaceRows"

// The only way to write to the store. A change names the fields it changes, so
// two tabs that edit different fields of one item both keep their edit. What
// was done to the items is recorded, which gives an undo of that edit alone.

type Fields = Record<string, unknown>

// `null`, not a missing field, when there was nothing before: taking an edit
// back clears a field, it does not pretend that it was never set.

export type ItemChange = { table: ItemTable; key: string } & (
  | { type: "add"; row: Fields }
  | { type: "remove"; row: Fields }
  | { type: "set"; before: Fields; after: Fields }
)

/** What a write can do. Everything it does is saved, or nothing is. */
export type WorkspaceTransaction = Pick<TableAccess, "get" | "all"> & {
  /** Adds an item; does nothing when its key is taken. */
  add: <T extends ItemTable>(table: T, row: WorkspaceRows[T]) => Promise<void>
  /**
   * Changes fields of an item: `null` clears one. A missing item is made from
   * `created`, or left missing without it: another tab removed it. An undo
   * clears the fields of an item made this way and keeps the item.
   */
  set: <T extends ItemTable>(
    table: T,
    key: string,
    fields: Partial<WorkspaceRows[T]>,
    created?: WorkspaceRows[T],
  ) => Promise<void>
  /** Removes an item. */
  remove: (table: ItemTable, key: string) => Promise<void>
  /** Saves what can be fetched or computed again: never part of an undo. */
  keep: <T extends SupportTable>(
    table: T,
    row: WorkspaceRows[T],
  ) => Promise<void>
  forget: (table: SupportTable, key: string) => Promise<void>
}

export type WorkspaceWork<R> = (tx: WorkspaceTransaction) => Promise<R>

const same = (a: unknown, b: unknown) =>
  a === b || JSON.stringify(a) === JSON.stringify(b)

const recordInto = (
  tables: TableAccess,
  changes: ItemChange[],
): WorkspaceTransaction => {
  const add: WorkspaceTransaction["add"] = async (table, row) => {
    const key = (row as Fields)[TABLE_KEYS[table]] as string
    if (await tables.get(table, key)) return
    await tables.put(table, row)
    changes.push({ type: "add", table, key, row })
  }
  return {
    get: tables.get,
    all: tables.all,
    add,
    set: async <T extends ItemTable>(
      table: T,
      key: string,
      fields: Partial<WorkspaceRows[T]>,
      created?: WorkspaceRows[T],
    ) => {
      const row: Fields | undefined = await tables.get(table, key)
      if (!row) {
        if (!created) return
        await tables.put(table, { ...created, ...fields })
        const before: Fields = {}
        for (const name of Object.keys(fields)) before[name] = null
        changes.push({ type: "set", table, key, before, after: fields })
        return
      }
      const before: Fields = {}
      const after: Partial<WorkspaceRows[T]> = {}
      for (const name of Object.keys(fields) as (keyof typeof fields &
        string)[]) {
        if (same(row[name], fields[name])) continue
        before[name] = row[name] ?? null
        after[name] = fields[name]
      }
      if (Object.keys(after).length === 0) return
      await tables.update(table, key, after)
      changes.push({ type: "set", table, key, before, after })
    },
    remove: async (table, key) => {
      const row = await tables.get(table, key)
      if (!row) return
      await tables.remove(table, key)
      changes.push({ type: "remove", table, key, row })
    },
    keep: tables.put,
    forget: tables.remove,
  }
}

/** Runs `work` in one transaction. Rejects, with nothing saved, on failure. */
export function writeWorkspace<R>(
  backend: WorkspaceBackend,
  work: WorkspaceWork<R>,
): Promise<{ value: R; changes: ItemChange[] }> {
  return backend.transaction(async (tables) => {
    const changes: ItemChange[] = []
    const value = await work(recordInto(tables, changes))
    return { value, changes }
  })
}

/**
 * The work that takes `changes` back. Only fields that still hold what the edit
 * wrote are restored: what was changed since, here or in another tab, stays.
 */
export const undoWork =
  (changes: readonly ItemChange[]): WorkspaceWork<void> =>
  async (tx) => {
    for (const change of [...changes].reverse()) {
      const { table, key } = change
      const row: Fields | undefined = await tx.get(table, key)
      if (change.type === "remove") {
        await tx.add(table, change.row as WorkspaceRows[typeof table])
      } else if (change.type === "add") {
        if (same(row, change.row)) await tx.remove(table, key)
      } else if (row) {
        const restored = Object.entries(change.before).filter(([name]) =>
          same(row[name], change.after[name]),
        )
        await tx.set(table, key, Object.fromEntries(restored))
      }
    }
  }
