import { readFileSync } from "node:fs"
import { join } from "node:path"

import {
  createMigrationRepository,
  type MigrationSqlite,
  type RunTransaction,
} from "@/db/legacy-migration"
import { withRecordImport } from "@/features/legacy-migration/data/record-import"
import { withTaskImport } from "@/features/legacy-migration/data/task-import"

import { NodeExpoDatabase } from "./node-expo-sqlite"
import { watchWrites } from "./write-guard"

export function openMigrationTestDatabase(path = ":memory:") {
  const client = new NodeExpoDatabase(path)
  const database = client.sqlite
  // These tests close the file, they never cut the power: waiting for the disk after
  // each statement only makes them slow.
  database.exec("PRAGMA synchronous = OFF")
  // The app's driver, on the same database: the global mock replaces it.
  const { drizzle } = jest.requireActual<
    typeof import("drizzle-orm/expo-sqlite")
  >("drizzle-orm/expo-sqlite")
  const db = drizzle(client as unknown as Parameters<typeof drizzle>[0])
  const folder = join(__dirname, "..", "db", "migrations")
  const journal = JSON.parse(
    readFileSync(join(folder, "meta", "_journal.json"), "utf8"),
  ) as { entries: { tag: string }[] }
  if (
    !database
      .prepare(
        "SELECT name FROM sqlite_master WHERE name = 'legacy_migration_run'",
      )
      .get()
  ) {
    for (const entry of journal.entries)
      database.exec(readFileSync(join(folder, `${entry.tag}.sql`), "utf8"))
  }
  watchWrites(client)
  const transaction: RunTransaction = (task) => db.transaction(task)
  return {
    database,
    db,
    repository: withTaskImport(
      withRecordImport(
        createMigrationRepository(client as MigrationSqlite, transaction),
      ),
    ),
  }
}
