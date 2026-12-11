/** @jest-environment ./jest/node-environment.js */

import { readFileSync } from "node:fs"
import { join } from "node:path"
import { DatabaseSync } from "node:sqlite"

// The read runs against a REAL SQLite database (the committed migrations on an
// in-memory `node:sqlite` database, the SQL Drizzle builds run through the
// sqlite-proxy driver), as in calendar/data/sync/hooks.test.ts.

let mockSqlite: DatabaseSync

jest.mock("@/db", () => {
  const actual = jest.requireActual<object>("@/db")
  const { drizzle } = jest.requireActual<{
    drizzle: (
      callback: (
        sql: string,
        params: unknown[],
        method: string,
      ) => Promise<{ rows: unknown[] }>,
    ) => unknown
  }>("drizzle-orm/sqlite-proxy")
  return {
    ...actual,
    db: drizzle(async (sql, params, method) => {
      const statement = mockSqlite.prepare(sql)
      if (method === "run") {
        statement.run(...(params as never[]))
        return { rows: [] }
      }
      const rows = statement
        .all(...(params as never[]))
        .map((row) => Object.values(row as object))
      return { rows: method === "get" ? (rows[0] ?? []) : rows }
    }),
  }
})

// Required after the mock so the selector binds the proxy `db`.
/* eslint-disable @typescript-eslint/no-require-imports */
const { selectOwnerPersonalEvents } =
  require("./hooks") as typeof import("./hooks")
const { findByEvent, readChecklistProgress, setChecked } =
  require("@/features/event-checklists/data") as typeof import("@/features/event-checklists/data")
/* eslint-enable @typescript-eslint/no-require-imports */

const MIGRATIONS_DIR = join(__dirname, "..", "..", "..", "db", "migrations")

function migrate(database: DatabaseSync): void {
  const journal = JSON.parse(
    readFileSync(join(MIGRATIONS_DIR, "meta", "_journal.json"), "utf8"),
  ) as { entries: { idx: number; tag: string }[] }
  for (const entry of [...journal.entries].sort((a, b) => a.idx - b.idx)) {
    const sql = readFileSync(join(MIGRATIONS_DIR, `${entry.tag}.sql`), "utf8")
    for (const statement of sql.split("--> statement-breakpoint")) {
      if (statement.trim() !== "") database.exec(statement)
    }
  }
}

function insertPersonalEvent(uid: string): void {
  mockSqlite
    .prepare(
      `INSERT INTO personal_events (uid, title, color, starts_at, ends_at, exported_at, location, description)
       VALUES (?, 'Mine', '#E91E63', '2026-12-15T10:00:00.000Z', '2026-12-15T11:00:00.000Z', '2026-06-01T00:00:00.000Z', NULL, NULL)`,
    )
    .run(uid)
}

function insertChecklistItem(uuid: string, eventUid: string, order = 1): void {
  mockSqlite
    .prepare(
      `INSERT INTO checklist_items (uuid, event_uid, content, is_checked, "order", created_at, updated_at, deleted_at)
       VALUES (?, ?, 'Task', 0, ?, NULL, NULL, NULL)`,
    )
    .run(uuid, eventUid, order)
}

async function ownerUids(owners: readonly string[]): Promise<string[]> {
  const rows = (await selectOwnerPersonalEvents(owners)) as { uid: string }[]
  return rows.map((row) => row.uid).sort()
}

beforeEach(() => {
  mockSqlite = new DatabaseSync(":memory:")
  migrate(mockSqlite)
})

afterEach(() => {
  mockSqlite.close()
})

describe("selectOwnerPersonalEvents on real SQLite", () => {
  it("matches a legacy whitespace-padded uid by its trimmed value", async () => {
    insertPersonalEvent("  pers-1  ")
    insertPersonalEvent("\tpers-2\n")
    insertPersonalEvent("pers-3")
    insertPersonalEvent("other")
    await expect(ownerUids(["pers-1", "pers-2", "pers-3"])).resolves.toEqual([
      "\tpers-2\n",
      "  pers-1  ",
      "pers-3",
    ])
  })

  it("reads nothing without an owner uid", async () => {
    insertPersonalEvent("pers-1")
    await expect(ownerUids([])).resolves.toEqual([])
  })
})

describe("checklist reads on real SQLite", () => {
  it("join a legacy whitespace-padded checklist owner uid by its trimmed value", async () => {
    insertChecklistItem("padded", "  pers-1  ", 1)
    insertChecklistItem("clean", "pers-1", 2)
    insertChecklistItem("other", "pers-10", 1)

    const items = await findByEvent("pers-1")
    expect(items.map((item) => [item.uuid, item.eventUid])).toEqual([
      ["padded", "pers-1"],
      ["clean", "pers-1"],
    ])

    // A write by uuid still reaches the padded row.
    await setChecked("padded", true)
    const progress = await readChecklistProgress(["pers-1"])
    expect([...progress]).toEqual([
      ["pers-1", { completed: 1, total: 2, isComplete: false }],
    ])
  })
})
