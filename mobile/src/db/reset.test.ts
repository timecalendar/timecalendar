/** @jest-environment ./jest/node-environment.js */

import { sql } from "drizzle-orm"

import {
  clearAppDatabase,
  dump,
  migrateAppDatabase,
} from "@/test-support/app-database"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"

import { db, resetBackendDatabase, writeDeviceData } from "./index"

jest.mock("expo-sqlite", () =>
  jest.requireActual<object>("@/test-support/node-expo-sqlite"),
)
jest.unmock("drizzle-orm/expo-sqlite")
jest.unmock("drizzle-orm/expo-sqlite/migrator")

// The import from the old app happens once per phone, whatever the environment.
const TABLES_THAT_STAY = [
  "legacy_migration_report_outbox",
  "legacy_migration_run",
]

let database: NodeExpoDatabase

/** One row in every table, made from its own columns. */
function seedEveryTable(): void {
  for (const table of Object.keys(dump(database))) {
    const columns = database.sqlite
      .prepare(`PRAGMA table_info("${table}")`)
      .all() as { name: string }[]
    database.sqlite.exec(
      `INSERT INTO "${table}" (${columns.map(({ name }) => `"${name}"`).join()})
       VALUES (${columns.map(() => "1").join()})`,
    )
  }
}

const filledTables = () =>
  Object.entries(dump(database))
    .filter(([, rows]) => rows.length > 0)
    .map(([name]) => name)

beforeAll(async () => {
  database = await migrateAppDatabase()
})

beforeEach(() => {
  clearAppDatabase(database)
  seedEveryTable()
})

// The environment-switch proof: a table missing from the list leaves another
// environment's private schedule data on the device. `switch.ts` calls
// resetBackendDatabase(). A new table fails here until somebody decides.
it("empties every table that belongs to one server, and only those", () => {
  expect(filledTables().length).toBeGreaterThan(TABLES_THAT_STAY.length)

  resetBackendDatabase()

  expect(filledTables()).toEqual(TABLES_THAT_STAY)
})

it("filters every DELETE so SQLite cannot truncate past the update hook", () => {
  const deletes: string[] = []
  database.onExecute = (source) => {
    if (/^delete/iu.test(source)) deletes.push(source)
  }

  resetBackendDatabase()

  expect(deletes.length).toBeGreaterThan(0)
  for (const source of deletes) expect(source).toMatch(/where 1 = 1$/iu)
})

it("leaves everything in place when one table fails", () => {
  const before = dump(database)
  database.onExecute = (source) => {
    if (/^delete from "personal_events"/iu.test(source))
      throw new Error("disk full")
  }

  expect(() => resetBackendDatabase()).toThrow("disk full")

  expect(dump(database)).toEqual(before)
})

it("joins a transaction, so that demo data replaces everything or nothing", () => {
  const before = dump(database)

  expect(() =>
    db.transaction((tx) => {
      writeDeviceData([{ action: "empty" }], { tx })
      tx.run(sql`insert into no_such_table values (1)`)
    }),
  ).toThrow()

  expect(dump(database)).toEqual(before)
})
