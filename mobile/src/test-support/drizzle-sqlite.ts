import { drizzle } from "drizzle-orm/sqlite-proxy"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { DatabaseSync, type SQLInputValue } from "node:sqlite"

// A REAL Drizzle database for repository tests: drizzle-orm's sqlite-proxy
// driver over an in-memory `node:sqlite` DatabaseSync with every committed
// migration applied. Where `fake-db.ts` proves a repository's query SHAPE, this
// proves the SQL it builds actually runs against the shipped schema — upserts,
// conflict targets, GROUP BY, the `1 = 1` delete — with real SQLite semantics.
//
// The proxy driver is async while the app's expo driver is sync, so this is for
// repositories whose writes are awaited statements (no `db.transaction` with
// sync `.run()` executors — those stay on fake-db). Requires the `node` Jest
// environment (`node:sqlite` is a Node 24 built-in), like
// src/db/migrations.sqlite.test.ts.
//
// Usage — hand `.db` to the @/db mock with the real schema and operators:
//
//     const mockSqlite = openDrizzleTestDatabase()
//     jest.mock("@/db", () => ({
//       ...jest.requireActual("@/db/schema"),
//       ...jest.requireActual("drizzle-orm"),
//       ...jest.requireActual("@/db/mappers"),
//       db: mockSqlite.db,
//     }))

const MIGRATIONS_DIR = join(__dirname, "..", "db", "migrations")

export function openDrizzleTestDatabase() {
  const database = new DatabaseSync(":memory:")
  const journal = JSON.parse(
    readFileSync(join(MIGRATIONS_DIR, "meta", "_journal.json"), "utf8"),
  ) as { entries: { idx: number; tag: string }[] }
  for (const entry of [...journal.entries].sort((a, b) => a.idx - b.idx)) {
    const sql = readFileSync(join(MIGRATIONS_DIR, `${entry.tag}.sql`), "utf8")
    for (const statement of sql.split("--> statement-breakpoint")) {
      if (statement.trim() !== "") database.exec(statement)
    }
  }

  const db = drizzle(async (sql, params, method) => {
    const statement = database.prepare(sql)
    const values = params as SQLInputValue[]
    if (method === "run") {
      statement.run(...values)
      return { rows: [] }
    }
    // The proxy maps positional rows onto the selected fields.
    statement.setReturnArrays(true)
    if (method === "get") {
      return { rows: statement.get(...values) as unknown as unknown[] }
    }
    return { rows: statement.all(...values) }
  })

  return { database, db }
}
