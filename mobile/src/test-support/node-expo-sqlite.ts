import { DatabaseSync, type SQLInputValue } from "node:sqlite"

// `expo-sqlite` over Node's own SQLite: the part of it that Drizzle's expo driver
// and src/db/ call. With it a test runs the app's real `@/db`, its real driver and
// its real transactions, which are synchronous. Node has no update hook, so live
// queries hear nothing: test-support/fake-db.ts stays the tool for those.
//
// A test file needs the node environment and three lines before its imports:
//
//     /** @jest-environment ./jest/node-environment.js */
//     jest.mock("expo-sqlite", () => jest.requireActual("@/test-support/node-expo-sqlite"))
//     jest.unmock("drizzle-orm/expo-sqlite")
//     jest.unmock("drizzle-orm/expo-sqlite/migrator")
//
// then `await migrateAppDatabase()` of test-support/app-database.ts.

class NodeExpoStatement {
  constructor(
    private readonly database: NodeExpoDatabase,
    private readonly source: string,
  ) {}

  private prepare() {
    return this.database.sqlite.prepare(this.source)
  }

  executeSync(params: SQLInputValue[]) {
    this.database.onExecute?.(this.source)
    const statement = this.prepare()
    if (statement.columns().length > 0) {
      const rows = statement.all(...params)
      return {
        changes: 0,
        lastInsertRowId: 0,
        getAllSync: () => rows,
        getFirstSync: () => rows[0] ?? null,
      }
    }
    const { changes, lastInsertRowid } = statement.run(...params)
    return {
      changes: Number(changes),
      lastInsertRowId: Number(lastInsertRowid),
      getAllSync: () => [],
      getFirstSync: () => null,
    }
  }

  executeForRawResultSync(params: SQLInputValue[]) {
    this.database.onExecute?.(this.source)
    const statement = this.prepare()
    statement.setReturnArrays(true)
    const rows = statement.all(...params)
    return { getAllSync: () => rows, getFirstSync: () => rows[0] ?? null }
  }
}

export class NodeExpoDatabase {
  readonly sqlite: DatabaseSync
  /** Called before each statement. A throw makes that statement fail. */
  onExecute: ((source: string) => void) | undefined

  constructor(path = ":memory:") {
    this.sqlite = new DatabaseSync(path)
  }

  prepareSync(source: string) {
    // Like the real one, a mistake in the statement shows here.
    this.sqlite.prepare(source)
    return new NodeExpoStatement(this, source)
  }

  execSync(source: string): void {
    this.sqlite.exec(source)
  }

  runSync(source: string, ...params: SQLInputValue[]) {
    return this.prepareSync(source).executeSync(params)
  }

  getFirstSync(source: string, ...params: SQLInputValue[]) {
    return this.prepareSync(source).executeSync(params).getFirstSync()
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

export const addDatabaseChangeListener = () => ({ remove() {} })
