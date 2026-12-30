import { eq, getTableName, sql } from "drizzle-orm"
import type { SQLiteColumn, SQLiteTable } from "drizzle-orm/sqlite-core"

import type { Row } from "./record-kinds"
import type { Writer } from "./write-records"

// What each edit of one call runs, made once for that call. Most of the time of a
// short statement goes to building its text and preparing it: "show all" can give
// hundreds of edits to one call, and with an account each runs eight statements.

export interface Statements {
  /** `make` gives a prepared query, with `sql.placeholder` for what differs. */
  reuse: <T>(name: string, make: () => T) => T
  /** With `key`, a row that has the same one is written over. */
  insert: (
    table: SQLiteTable,
    row: Row,
    key?: { name: string; column: SQLiteColumn },
  ) => void
  update: (
    table: SQLiteTable,
    set: Row,
    id: SQLiteColumn,
    value: unknown,
  ) => void
}

/** Not the name of a column. */
const WHERE = "where id"

/** They run in `tx`, and must not outlive it. */
export function createStatements(tx: Writer): Statements {
  const made = new Map<string, unknown>()

  const reuse: Statements["reuse"] = (name, make) => {
    if (!made.has(name)) made.set(name, make())
    return made.get(name) as ReturnType<typeof make>
  }

  /**
   * A null is written in the text: Drizzle passes the value of a placeholder to the
   * column, and one that holds a yes or a no turns null into no.
   *
   * Compute the cache key directly without allocating placeholder objects on hits.
   */
  function cacheKey(action: string, table: SQLiteTable, row: Row): string {
    let key = `${action}\0${getTableName(table)}`
    for (const name in row) {
      const value = row[name]
      if (value === undefined) continue
      key += `\0${name}${value === null ? "=0" : "=1"}`
    }
    return key
  }

  function placeholderRow(row: Row): Record<string, unknown> {
    const out: Record<string, unknown> = {}
    for (const name in row) {
      const value = row[name]
      if (value === undefined) continue
      out[name] = value === null ? null : sql.placeholder(name)
    }
    return out
  }

  return {
    reuse,
    insert: (table, values, key) => {
      const action = key ? `insert or update by ${key.name}` : "insert"
      const name = cacheKey(action, table, values)
      reuse(name, () => {
        const row = placeholderRow(values)
        const insert = tx.insert(table).values(row)
        if (!key) return insert.prepare()
        const { [key.name]: _, ...set } = row
        return insert.onConflictDoUpdate({ target: key.column, set }).prepare()
      }).run(values)
    },
    update: (table, set, id, value) => {
      const name = cacheKey(`update by ${id.name}`, table, set)
      reuse(name, () =>
        tx
          .update(table)
          .set(placeholderRow(set))
          .where(eq(id, sql.placeholder(WHERE)))
          .prepare(),
      ).run({ ...set, [WHERE]: value })
    },
  }
}
