import { migrate } from "drizzle-orm/expo-sqlite/migrator"

import { db } from "@/db"
import migrations from "@/db/migrations/migrations"

import type { NodeExpoDatabase } from "./node-expo-sqlite"
import { watchWrites } from "./write-guard"

type AppDatabase = Parameters<typeof migrate>[0]

/** The bundle as an app that knows only the first `count` migrations has it. */
export const migrationsUpTo = (count: number): typeof migrations => ({
  ...migrations,
  journal: {
    ...migrations.journal,
    entries: migrations.journal.entries.slice(0, count),
  },
})

/** The SQLite handle behind a Drizzle database of node-expo-sqlite.ts. */
export const clientOf = (database: object): NodeExpoDatabase =>
  (database as { $client: NodeExpoDatabase }).$client

/** Applies the app's migrations, with the app's migrator, to its `@/db`. */
export async function migrateAppDatabase(
  database: AppDatabase = db,
  bundle: typeof migrations = migrations,
): Promise<NodeExpoDatabase> {
  await migrate(database, bundle)
  const client = clientOf(database)
  watchWrites(client)
  return client
}

/** Every row of every table, by table name, without the migrator's own. */
export function dump(database: NodeExpoDatabase): Record<string, object[]> {
  const tables = database.sqlite
    .prepare(
      `SELECT name FROM sqlite_master WHERE type = 'table'
       AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '\\_\\_%' ESCAPE '\\'
       ORDER BY name`,
    )
    .all() as { name: string }[]
  return Object.fromEntries(
    tables.map(({ name }) => [
      name,
      database.sqlite.prepare(`SELECT * FROM "${name}"`).all(),
    ]),
  )
}

/** Empties every table, and says so, so that one database serves a whole file. */
export function clearAppDatabase(database: NodeExpoDatabase): void {
  database.onExecute = undefined
  for (const table of Object.keys(dump(database)))
    database.runSync(`DELETE FROM "${table}"`)
}
