/** @jest-environment ./jest/node-environment.js */

import { readFileSync } from "node:fs"
import { join } from "node:path"
import { DatabaseSync } from "node:sqlite"

// `migrate.test.ts` proves the wiring of the runner against mocks. This file applies the
// committed SQL to a real database, read from disk: Jest has no transformer for `.sql`.
//
// A migration added after the first release needs a test here of its own: it must apply to a
// database that already has rows, and leave them as they were.

interface JournalEntry {
  idx: number
  tag: string
}

const MIGRATIONS_DIR = join(__dirname, "migrations")

const { entries } = JSON.parse(
  readFileSync(join(MIGRATIONS_DIR, "meta", "_journal.json"), "utf8"),
) as { entries: JournalEntry[] }

let db: DatabaseSync

const names = (type: "table" | "index"): string[] =>
  (
    db.prepare("SELECT name FROM sqlite_master WHERE type = ?").all(type) as {
      name: string
    }[]
  ).map((row) => row.name)

beforeEach(() => {
  db = new DatabaseSync(":memory:")
  for (const { tag } of [...entries].sort((a, b) => a.idx - b.idx))
    db.exec(readFileSync(join(MIGRATIONS_DIR, `${tag}.sql`), "utf8"))
})

afterEach(() => {
  db.close()
})

it("starts from the schema of the first release", () => {
  expect(entries[0]?.tag).toBe("0000_first_release")
})

it("creates the tables of what a student has, and nothing in them", () => {
  const tables = names("table")
  expect(tables).toEqual(
    expect.arrayContaining([
      "user_calendars",
      "calendar_events",
      "personal_events",
      "checklist_items",
      "subject_overrides",
      "activity_logs",
      "activity_state",
    ]),
  )
  for (const table of tables)
    expect(db.prepare(`SELECT COUNT(*) AS n FROM "${table}"`).get()).toEqual({
      n: 0,
    })
})

it("creates the indexes that the screens read with", () => {
  expect(names("index")).toEqual(
    expect.arrayContaining([
      "activity_logs_calendar_id_idx",
      "activity_logs_created_at_idx",
      "calendar_events_range_idx",
      "checklist_items_event_uid_idx",
      "personal_events_range_idx",
    ]),
  )
})

it("serves the window range scan from the calendar_events index", () => {
  const plan = db
    .prepare(
      `EXPLAIN QUERY PLAN SELECT * FROM calendar_events
       WHERE all_day = 0 AND starts_at < '2026-07-01' AND ends_at > '2026-06-01'`,
    )
    .all() as { detail: string }[]
  expect(plan.map((row) => row.detail).join(" ")).toContain(
    "calendar_events_range_idx",
  )
})

it("rejects a second row for the same normalized key", () => {
  const insert = `INSERT INTO subject_overrides (normalized_key, raw_title, updated_at)
                  VALUES ('inf3042', 'INF3042', '2026-12-11T08:00:00.000Z')`
  db.exec(insert)
  expect(() => db.exec(insert)).toThrow(/UNIQUE|PRIMARY KEY/i)
})

it("rejects a calendar without the id that its account knows it by", () => {
  const insert = (id: string, subscription: string) =>
    db.exec(
      `INSERT INTO user_calendars (id, token, name, school_name, school_id, last_updated_at, created_at, visible, subscription_id)
       VALUES ('${id}', 'tok-${id}', 'L3', NULL, NULL, '2026-06-16T09:00:00.000Z', '2026-06-01T09:00:00.000Z', 1, ${subscription})`,
    )
  expect(() => insert("a", "NULL")).toThrow(/NOT NULL/)
  insert("b", "'one'")
  expect(() => insert("c", "'one'")).toThrow(/UNIQUE/)
})
