import {
  DatabaseSync,
  type SQLInputValue,
  type StatementSync,
} from "node:sqlite"

// `expo-sqlite` over Node's own SQLite: the part of it that Drizzle's expo driver
// and src/db/ call. With it a test runs the app's real `@/db`, its real driver and
// its real transactions, which are synchronous. Node has no update hook: a write
// tells the name of its table at once, from the text of the statement, and once
// however many rows it changed. Statements given to `sqlite` itself tell nothing.
//
// A test file needs the node environment and three lines before its imports:
//
//     /** @jest-environment ./jest/node-environment.js */
//     jest.mock("expo-sqlite", () => jest.requireActual("@/test-support/node-expo-sqlite"))
//     jest.unmock("drizzle-orm/expo-sqlite")
//     jest.unmock("drizzle-orm/expo-sqlite/migrator")
//
// then `await migrateAppDatabase()` of test-support/app-database.ts.

type ChangeListener = (event: { tableName: string }) => void
const listeners = new Set<ChangeListener>()

const WRITTEN_TABLE = /^\s*(?:insert\s+into|update|delete\s+from)\s+"?(\w+)"?/iu

let held: string[] | null = null

function tell(tableName: string): void {
  if (held) held.push(tableName)
  else for (const listener of [...listeners]) listener({ tableName })
}

function announce(source: string, changes: number): void {
  const tableName = WRITTEN_TABLE.exec(source)?.[1]
  if (tableName && changes > 0) tell(tableName)
}

/** On a phone the screens hear of a write a moment later: gives what tells them. */
export function holdChanges(): () => void {
  const waiting: string[] = []
  held = waiting
  return () => {
    held = null
    waiting.forEach(tell)
  }
}

/** Rows can be read once, as with the real one: it asks for a reset first. */
function readOnce<T>(rows: T[], onRowsLeft?: () => void) {
  let isRead = false
  const take = (): T[] => {
    if (isRead) throw new Error("The SQLite cursor has been shifted")
    isRead = true
    return rows
  }
  const getFirstSync = () => {
    const [first] = take()
    // The real one stops there, and does not know yet that no row follows.
    if (first !== undefined) onRowsLeft?.()
    return first ?? null
  }
  return { getAllSync: take, getFirstSync }
}

class NodeExpoStatement {
  private prepared: StatementSync | undefined

  constructor(
    private readonly database: NodeExpoDatabase,
    private readonly source: string,
  ) {}

  /** Once, like the real one. */
  private prepare() {
    return (this.prepared ??= this.database.sqlite.prepare(this.source))
  }

  private readonly stayOpen = () => void this.database.openReads.add(this)

  finalizeSync(): void {
    this.database.openReads.delete(this)
  }

  executeSync(params: SQLInputValue[]) {
    this.finalizeSync()
    this.database.onExecute?.(this.source)
    const statement = this.prepare()
    if (statement.columns().length > 0) {
      const rows = statement.all(...params)
      // Those of the last write of the connection, as the real one gives.
      const written = this.database.sqlite
        .prepare(
          "SELECT changes() AS changes, last_insert_rowid() AS lastInsertRowId",
        )
        .get() as { changes: number; lastInsertRowId: number }
      announce(this.source, written.changes)
      return { ...written, ...readOnce(rows, this.stayOpen) }
    }
    const { changes, lastInsertRowid } = statement.run(...params)
    announce(this.source, Number(changes))
    return {
      changes: Number(changes),
      lastInsertRowId: Number(lastInsertRowid),
      ...readOnce([]),
    }
  }

  executeForRawResultSync(params: SQLInputValue[]) {
    this.finalizeSync()
    this.database.onExecute?.(this.source)
    const statement = this.prepare()
    statement.setReturnArrays(true)
    return readOnce(statement.all(...params), this.stayOpen)
  }
}

export class NodeExpoDatabase {
  readonly sqlite: DatabaseSync
  /** Called before each statement. A throw makes that statement fail. */
  onExecute: ((source: string) => void) | undefined
  /** Statements that were not read to their end. SQLite refuses `VACUUM` with one. */
  readonly openReads = new Set<object>()

  constructor(path = ":memory:") {
    this.sqlite = new DatabaseSync(path)
  }

  prepareSync(source: string) {
    // Like the real one, a mistake in the statement shows here.
    this.sqlite.prepare(source)
    return new NodeExpoStatement(this, source)
  }

  execSync(source: string): void {
    if (/^\s*vacuum/iu.test(source) && this.openReads.size > 0)
      throw new Error("cannot VACUUM - SQL statements in progress")
    this.sqlite.exec(source)
  }

  runSync(source: string, ...params: SQLInputValue[]) {
    return this.prepareSync(source).executeSync(params)
  }

  getFirstSync(source: string, ...params: SQLInputValue[]) {
    const statement = this.prepareSync(source)
    try {
      return statement.executeSync(params).getFirstSync()
    } finally {
      statement.finalizeSync()
    }
  }

  getAllSync(source: string, ...params: SQLInputValue[]) {
    return this.prepareSync(source).executeSync(params).getAllSync()
  }

  withTransactionSync(task: () => void): void {
    this.sqlite.exec("BEGIN")
    try {
      task()
      this.sqlite.exec("COMMIT")
    } catch (error) {
      this.sqlite.exec("ROLLBACK")
      throw error
    }
  }
}

/** Always a new database in memory, whatever the name. */
export const openDatabaseSync = (): NodeExpoDatabase => new NodeExpoDatabase()

export function addDatabaseChangeListener(listener: ChangeListener) {
  listeners.add(listener)
  return { remove: () => void listeners.delete(listener) }
}
