/** @jest-environment ./jest/node-environment.js */

import { readFileSync } from "node:fs"
import { join } from "node:path"
import { DatabaseSync } from "node:sqlite"

// The window range reads against a REAL SQLite database: the committed
// migrations applied to an in-memory `node:sqlite` database, and the very SQL
// Drizzle builds for each read (through drizzle's sqlite-proxy driver, which
// hands us the statement + params to run). Two properties, both only provable
// on real SQLite: every window read is served by its migration-0006 range
// index (a top-level OR of three ranges degrades to a full scan or a
// multi-index OR plan), and the rewritten predicate still returns exactly the
// intersecting rows — including a zero-duration point event at `from`.
// The `node:sqlite` caveats are the same as `src/db/migrations.sqlite.test.ts`.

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

// Required after the mock so the selectors bind the proxy `db`.
/* eslint-disable @typescript-eslint/no-require-imports */
const { selectSyncedDateOnlyRowsInRange, selectSyncedTimedRowsInRange } =
  require("./hooks") as typeof import("./hooks")
const { selectPersonalEventRowsInRange } =
  require("@/features/personal-events/data/repository") as typeof import("@/features/personal-events/data/repository")
/* eslint-enable @typescript-eslint/no-require-imports */

const MIGRATIONS_DIR = join(
  __dirname,
  "..",
  "..",
  "..",
  "..",
  "db",
  "migrations",
)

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

function insertCalendarEvent(
  uid: string,
  startsAt: string,
  endsAt: string,
  allDay = false,
): void {
  mockSqlite
    .prepare(
      `INSERT INTO calendar_events (uid, title, color, group_color, starts_at, ends_at, exported_at, location, description, all_day, teachers, tags, fields, type, user_calendar_id)
       VALUES (?, 'Event', '#1E88E5', '#0D47A1', ?, ?, '2026-06-01T00:00:00.000Z', NULL, NULL, ?, '[]', '[]', NULL, 'cm', 'cal-1')`,
    )
    .run(uid, startsAt, endsAt, allDay ? 1 : 0)
}

function insertPersonalEvent(uid: string, startsAt: string, endsAt: string) {
  mockSqlite
    .prepare(
      `INSERT INTO personal_events (uid, title, color, starts_at, ends_at, exported_at, location, description)
       VALUES (?, 'Mine', '#E91E63', ?, ?, '2026-06-01T00:00:00.000Z', NULL, NULL)`,
    )
    .run(uid, startsAt, endsAt)
}

interface BuiltQuery {
  toSQL(): { sql: string; params: unknown[] }
  then: PromiseLike<unknown[]>["then"]
}

function queryPlan(query: BuiltQuery): string {
  const { sql, params } = query.toSQL()
  return (
    mockSqlite
      .prepare(`EXPLAIN QUERY PLAN ${sql}`)
      .all(...(params as never[])) as { detail: string }[]
  )
    .map((row) => row.detail)
    .join(" | ")
}

async function uids(query: BuiltQuery): Promise<string[]> {
  const rows = (await query) as { uid: string }[]
  return rows.map((row) => row.uid).sort()
}

const from = new Date("2026-06-15T00:00:00.000Z")
const to = new Date("2026-06-22T00:00:00.000Z")

beforeEach(() => {
  mockSqlite = new DatabaseSync(":memory:")
  migrate(mockSqlite)
})

afterEach(() => {
  mockSqlite.close()
})

describe("selectSyncedTimedRowsInRange on real SQLite", () => {
  it("searches calendar_events_preferred_range_idx on all_day and starts_at without a correlated subquery", () => {
    const plan = queryPlan(
      selectSyncedTimedRowsInRange({ from, to }) as unknown as BuiltQuery,
    )
    expect(plan).toMatch(
      /SEARCH calendar_events USING INDEX calendar_events_preferred_range_idx \(all_day=\? AND starts_at<\?\)/,
    )
    expect(plan).not.toMatch(
      /MULTI-INDEX OR|SCAN calendar_events|CORRELATED SCALAR SUBQUERY/,
    )
  })

  it("returns exactly the rows intersecting [from, to), points at `from` included", async () => {
    insertCalendarEvent(
      "before",
      "2026-06-14T09:00:00.000Z",
      "2026-06-14T10:00:00.000Z",
    )
    insertCalendarEvent(
      "ends-at-from",
      "2026-06-14T23:00:00.000Z",
      "2026-06-15T00:00:00.000Z",
    )
    insertCalendarEvent(
      "crosses-from",
      "2026-06-14T23:00:00.000Z",
      "2026-06-15T01:00:00.000Z",
    )
    insertCalendarEvent(
      "point-at-from",
      "2026-06-15T00:00:00.000Z",
      "2026-06-15T00:00:00.000Z",
    )
    insertCalendarEvent(
      "inside",
      "2026-06-16T09:00:00.000Z",
      "2026-06-16T10:00:00.000Z",
    )
    insertCalendarEvent(
      "spans",
      "2026-06-10T00:00:00.000Z",
      "2026-06-30T00:00:00.000Z",
    )
    insertCalendarEvent(
      "starts-at-to",
      "2026-06-22T00:00:00.000Z",
      "2026-06-22T01:00:00.000Z",
    )
    insertCalendarEvent(
      "point-at-to",
      "2026-06-22T00:00:00.000Z",
      "2026-06-22T00:00:00.000Z",
    )
    insertCalendarEvent(
      "all-day",
      "2026-06-16T00:00:00.000Z",
      "2026-06-17T00:00:00.000Z",
      true,
    )

    await expect(
      uids(selectSyncedTimedRowsInRange({ from, to }) as unknown as BuiltQuery),
    ).resolves.toEqual(["crosses-from", "inside", "point-at-from", "spans"])
  })
})

describe("selectSyncedDateOnlyRowsInRange on real SQLite", () => {
  const civil = { fromDay: "2026-06-15", toDay: "2026-06-22" }

  it("searches calendar_events_preferred_range_idx on all_day and starts_at without a correlated subquery", () => {
    const plan = queryPlan(
      selectSyncedDateOnlyRowsInRange(civil) as unknown as BuiltQuery,
    )
    expect(plan).toMatch(
      /SEARCH calendar_events USING INDEX calendar_events_preferred_range_idx \(all_day=\? AND starts_at<\?\)/,
    )
    expect(plan).not.toMatch(
      /MULTI-INDEX OR|SCAN calendar_events|CORRELATED SCALAR SUBQUERY/,
    )
  })

  it("returns the floating days intersecting [fromDay, toDay)", async () => {
    insertCalendarEvent(
      "ends-at-from",
      "2026-06-14T00:00:00.000Z",
      "2026-06-15T00:00:00.000Z",
      true,
    )
    insertCalendarEvent(
      "first-day",
      "2026-06-15T00:00:00.000Z",
      "2026-06-16T00:00:00.000Z",
      true,
    )
    insertCalendarEvent(
      "spans",
      "2026-06-01T00:00:00.000Z",
      "2026-07-01T00:00:00.000Z",
      true,
    )
    insertCalendarEvent(
      "last-day",
      "2026-06-21T00:00:00.000Z",
      "2026-06-22T00:00:00.000Z",
      true,
    )
    insertCalendarEvent(
      "starts-at-to",
      "2026-06-22T00:00:00.000Z",
      "2026-06-23T00:00:00.000Z",
      true,
    )
    insertCalendarEvent(
      "timed",
      "2026-06-16T09:00:00.000Z",
      "2026-06-16T10:00:00.000Z",
    )

    await expect(
      uids(selectSyncedDateOnlyRowsInRange(civil) as unknown as BuiltQuery),
    ).resolves.toEqual(["first-day", "last-day", "spans"])
  })
})

describe("selectPersonalEventRowsInRange on real SQLite", () => {
  it("searches personal_events_range_idx on starts_at", () => {
    const plan = queryPlan(
      selectPersonalEventRowsInRange({ from, to }) as unknown as BuiltQuery,
    )
    expect(plan).toMatch(
      /SEARCH personal_events USING INDEX personal_events_range_idx \(starts_at<\?\)/,
    )
    // The series come from two small indexes, that are empty without one.
    expect(plan.match(/SCAN [^|]*[^ |]/g)).toEqual([
      "SCAN personal_events USING INDEX personal_events_repeat_idx",
      "SCAN personal_events USING INDEX personal_events_part_of_idx",
    ])
  })

  it("returns exactly the rows intersecting [from, to), points at `from` included", async () => {
    insertPersonalEvent(
      "ends-at-from",
      "2026-06-14T23:00:00.000Z",
      "2026-06-15T00:00:00.000Z",
    )
    insertPersonalEvent(
      "point-at-from",
      "2026-06-15T00:00:00.000Z",
      "2026-06-15T00:00:00.000Z",
    )
    insertPersonalEvent(
      "crosses-from",
      "2026-06-14T23:00:00.000Z",
      "2026-06-15T01:00:00.000Z",
    )
    insertPersonalEvent(
      "inside",
      "2026-06-16T09:00:00.000Z",
      "2026-06-16T10:00:00.000Z",
    )
    insertPersonalEvent(
      "point-at-to",
      "2026-06-22T00:00:00.000Z",
      "2026-06-22T00:00:00.000Z",
    )

    await expect(
      uids(
        selectPersonalEventRowsInRange({ from, to }) as unknown as BuiltQuery,
      ),
    ).resolves.toEqual(["crosses-from", "inside", "point-at-from"])
  })
})
