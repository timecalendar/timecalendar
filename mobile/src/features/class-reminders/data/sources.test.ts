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
const { selectExamEventUids } =
  require("./sources") as typeof import("./sources")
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

function insertExam(
  uid: string,
  startsAt: string,
  endsAt: string,
  allDay: boolean,
  type = "exam",
): void {
  mockSqlite
    .prepare(
      `INSERT INTO calendar_events (uid, title, color, group_color, starts_at, ends_at, exported_at, location, description, all_day, teachers, tags, fields, type, user_calendar_id)
       VALUES (?, 'Event', '#1E88E5', '#0D47A1', ?, ?, '2026-06-01T00:00:00.000Z', NULL, NULL, ?, '[]', '[]', NULL, ?, 'cal-1')`,
    )
    .run(uid, startsAt, endsAt, allDay ? 1 : 0, type)
}

async function examUids(window: Parameters<typeof selectExamEventUids>[0]) {
  const rows = (await selectExamEventUids(window)) as { uid: string }[]
  return rows.map((row) => row.uid).sort()
}

beforeEach(() => {
  mockSqlite = new DatabaseSync(":memory:")
  migrate(mockSqlite)
})

afterEach(() => {
  mockSqlite.close()
})

describe("selectExamEventUids on real SQLite", () => {
  it("keeps an ongoing multi-day all-day exam that started before the window", async () => {
    // Paris window: today 2026-12-14 → 2026-12-26.
    insertExam(
      "ongoing",
      "2026-12-12T00:00:00.000Z",
      "2026-12-16T00:00:00.000Z",
      true,
    )
    insertExam(
      "over",
      "2026-12-12T00:00:00.000Z",
      "2026-12-14T00:00:00.000Z",
      true,
    )
    insertExam(
      "day-11",
      "2026-12-25T00:00:00.000Z",
      "2026-12-26T00:00:00.000Z",
      true,
    )
    insertExam(
      "after",
      "2026-12-26T00:00:00.000Z",
      "2026-12-27T00:00:00.000Z",
      true,
    )
    insertExam(
      "class",
      "2026-12-15T00:00:00.000Z",
      "2026-12-16T00:00:00.000Z",
      true,
      "cm",
    )
    await expect(
      examUids({
        fromIso: "2026-12-13T23:00:00.000Z",
        toIso: "2026-12-25T23:00:00.000Z",
        fromDay: "2026-12-14",
        toDay: "2026-12-26",
      }),
    ).resolves.toEqual(["day-11", "ongoing"])
  })

  it("keeps today's all-day exam in a UTC- zone (America/Montreal)", async () => {
    // Montreal midnight is 05:00Z: the exam's 00:00Z start is before `fromIso`.
    insertExam(
      "today",
      "2026-12-14T00:00:00.000Z",
      "2026-12-16T00:00:00.000Z",
      true,
    )
    await expect(
      examUids({
        fromIso: "2026-12-14T05:00:00.000Z",
        toIso: "2026-12-26T05:00:00.000Z",
        fromDay: "2026-12-14",
        toDay: "2026-12-26",
      }),
    ).resolves.toEqual(["today"])
  })

  it("keeps timed exams by instant overlap, under way or starting at `from`", async () => {
    const window = {
      fromIso: "2026-12-14T09:00:00.000Z",
      toIso: "2026-12-26T00:00:00.000Z",
      fromDay: "2026-12-14",
      toDay: "2026-12-26",
    }
    insertExam(
      "under-way",
      "2026-12-14T08:00:00.000Z",
      "2026-12-14T10:00:00.000Z",
      false,
    )
    insertExam(
      "ended",
      "2026-12-14T07:00:00.000Z",
      "2026-12-14T09:00:00.000Z",
      false,
    )
    insertExam(
      "point-at-from",
      "2026-12-14T09:00:00.000Z",
      "2026-12-14T09:00:00.000Z",
      false,
    )
    insertExam(
      "at-to",
      "2026-12-26T00:00:00.000Z",
      "2026-12-26T02:00:00.000Z",
      false,
    )
    await expect(examUids(window)).resolves.toEqual([
      "point-at-from",
      "under-way",
    ])
  })
})
