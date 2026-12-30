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
      "activity_logs_created_at_id_idx",
      "calendar_events_calendar_order_idx",
      "calendar_events_display_uid_idx",
      "calendar_events_exam_idx",
      "calendar_events_preferred_range_idx",
      "calendar_events_preferred_title_idx",
      "calendar_events_range_idx",
      "calendar_events_title_idx",
      "checklist_items_event_uid_idx",
      "personal_events_range_idx",
    ]),
  )
})

it("applies migration 0001 to a populated first-release database without altering rows", () => {
  const populated = new DatabaseSync(":memory:")
  try {
    populated.exec(
      readFileSync(join(MIGRATIONS_DIR, "0000_first_release.sql"), "utf8"),
    )
    populated.exec(`
      INSERT INTO calendar_events (
        uid, display_uid, source_order, title, color, group_color,
        starts_at, ends_at, exported_at, location, description, all_day,
        teachers, tags, fields, type, user_calendar_id
      ) VALUES
        ('ev-1', NULL, 0, 'Maths', '#1E88E5', '#0D47A1',
         '2026-06-16T08:00:00.000Z', '2026-06-16T10:00:00.000Z',
         '2026-06-15T08:00:00.000Z', 'A1', NULL, 0, '[]', '[]', NULL, 'exam', 'cal-1'),
        ('ev-2', 'class-alias', 1, 'Physics', '#1E88E5', '#0D47A1',
         '2026-06-16T10:00:00.000Z', '2026-06-16T12:00:00.000Z',
         '2026-06-15T08:00:00.000Z', 'B2', NULL, 0, '[]', '[]', NULL, 'class', 'cal-1');
      INSERT INTO activity_logs (
        id, calendar_id, calendar_name, change_json, created_at, updated_at
      ) VALUES
        ('log-1', 'cal-1', 'L3', '{}', '2026-06-16T08:00:00.000Z', '2026-06-16T08:00:00.000Z');
    `)
    const beforeEvents = populated
      .prepare("SELECT * FROM calendar_events ORDER BY uid")
      .all()
    const beforeLogs = populated
      .prepare("SELECT * FROM activity_logs ORDER BY id")
      .all()

    populated.exec(
      readFileSync(
        join(MIGRATIONS_DIR, "0001_calm_captain_universe.sql"),
        "utf8",
      ),
    )

    expect(
      populated.prepare("SELECT * FROM calendar_events ORDER BY uid").all(),
    ).toEqual(beforeEvents)
    expect(
      populated.prepare("SELECT * FROM activity_logs ORDER BY id").all(),
    ).toEqual(beforeLogs)
  } finally {
    populated.close()
  }
})

it("serves hot queries from indexes without full table scans or temp sorts", () => {
  const planOf = (sqlText: string) =>
    (db.prepare(`EXPLAIN QUERY PLAN ${sqlText}`).all() as { detail: string }[])
      .map((row) => row.detail)
      .join(" | ")

  const eventLookup = planOf(
    `SELECT * FROM calendar_events
     WHERE (display_uid IS NULL AND uid = 'ev-1') OR display_uid = 'ev-1'`,
  )
  expect(eventLookup).toContain("calendar_events_display_uid_idx")
  expect(eventLookup).not.toContain("SCAN calendar_events")

  const examPlan = planOf(
    `SELECT uid FROM calendar_events
     WHERE type = 'exam' AND ends_at > '2026-06-01' AND starts_at < '2026-07-01'`,
  )
  expect(examPlan).toContain("calendar_events_exam_idx")
  expect(examPlan).not.toContain("SCAN calendar_events")

  const titlePlan = planOf(
    `SELECT uid FROM calendar_events WHERE title = 'Maths'`,
  )
  expect(titlePlan).toContain("calendar_events_title_idx")
  expect(titlePlan).not.toContain("SCAN calendar_events")

  const calendarOrderPlan = planOf(
    `SELECT * FROM calendar_events
     WHERE user_calendar_id = 'cal-1' ORDER BY source_order ASC`,
  )
  expect(calendarOrderPlan).toContain("calendar_events_calendar_order_idx")
  expect(calendarOrderPlan).not.toContain("TEMP B-TREE")

  const activityPlan = planOf(
    `SELECT * FROM activity_logs ORDER BY created_at DESC, id DESC`,
  )
  expect(activityPlan).toContain("activity_logs_created_at_id_idx")
  expect(activityPlan).not.toContain("TEMP B-TREE")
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

it("migrates 0000 -> 0001 -> 0002, backfilling is_preferred and preserving all data", () => {
  const pre = new DatabaseSync(":memory:")
  try {
    pre.exec(
      readFileSync(join(MIGRATIONS_DIR, "0000_first_release.sql"), "utf8"),
    )
    pre.exec(`
      INSERT INTO user_calendars (id, token, name, school_name, school_id, last_updated_at, created_at, visible, subscription_id) VALUES
        ('cal-hidden', 'tok-h', 'Hidden', NULL, NULL, '2026-09-01T00:00:00.000Z', '2026-09-01T00:00:00.000Z', 0, 'sub-h'),
        ('cal-visible-1', 'tok-v1', 'Vis1', NULL, NULL, '2026-09-01T00:00:00.000Z', '2026-09-01T00:00:00.000Z', 1, 'sub-v1'),
        ('cal-visible-2', 'tok-v2', 'Vis2', NULL, NULL, '2026-09-01T00:00:00.000Z', '2026-09-01T00:00:00.000Z', 1, 'sub-v2');

      INSERT INTO calendar_events (uid, display_uid, source_order, title, color, group_color, starts_at, ends_at, exported_at, location, description, all_day, teachers, tags, fields, type, user_calendar_id) VALUES
        ('shared', NULL, 0, 'Shared', '#111111', '#222222', '2026-10-01T08:00:00.000Z', '2026-10-01T10:00:00.000Z', '2026-09-01T00:00:00.000Z', 'Room H', NULL, 0, '[]', '[]', NULL, 'cm', 'cal-hidden'),
        ('shared', NULL, 1, 'Shared', '#111111', '#222222', '2026-10-01T08:00:00.000Z', '2026-10-01T10:00:00.000Z', '2026-09-01T00:00:00.000Z', 'Room V2', NULL, 0, '[]', '[]', NULL, 'cm', 'cal-visible-2'),
        ('shared', NULL, 2, 'Shared', '#111111', '#222222', '2026-10-01T08:00:00.000Z', '2026-10-01T10:00:00.000Z', '2026-09-01T00:00:00.000Z', 'Room V1', NULL, 0, '[]', '[]', NULL, 'cm', 'cal-visible-1'),
        ('hidden-vs-orphan', NULL, 0, 'Fallback', '#111111', '#222222', '2026-10-02T08:00:00.000Z', '2026-10-02T10:00:00.000Z', '2026-09-01T00:00:00.000Z', 'Room O', NULL, 0, '[]', '[]', NULL, 'cm', 'cal-orphan'),
        ('hidden-vs-orphan', NULL, 5, 'Fallback', '#111111', '#222222', '2026-10-02T08:00:00.000Z', '2026-10-02T10:00:00.000Z', '2026-09-01T00:00:00.000Z', 'Room H', NULL, 0, '[]', '[]', NULL, 'cm', 'cal-hidden'),
        ('reused', 'class-a', 0, 'Bio', '#111111', '#222222', '2026-10-03T08:00:00.000Z', '2026-10-03T10:00:00.000Z', '2026-09-01T00:00:00.000Z', 'R1', NULL, 0, '[]', '[]', NULL, 'exam', 'cal-visible-1'),
        ('reused', 'class-b', 1, 'Chem', '#111111', '#222222', '2026-10-03T10:00:00.000Z', '2026-10-03T12:00:00.000Z', '2026-09-01T00:00:00.000Z', 'R2', NULL, 0, '[]', '[]', NULL, 'exam', 'cal-visible-2');

      INSERT INTO activity_logs (id, calendar_id, calendar_name, change_json, created_at, updated_at) VALUES
        ('log-1', 'cal-visible-1', 'Vis1', '{}', '2026-09-01T00:00:00.000Z', '2026-09-01T00:00:00.000Z');
    `)
    const beforeEvents = pre
      .prepare(
        `SELECT uid, display_uid, source_order, title, color, group_color,
                starts_at, ends_at, exported_at, location, description, all_day,
                teachers, tags, fields, type, user_calendar_id
         FROM calendar_events
         ORDER BY uid, user_calendar_id`,
      )
      .all()
    const beforeLogs = pre
      .prepare("SELECT * FROM activity_logs ORDER BY id")
      .all()

    for (const { tag } of [...entries].sort((a, b) => a.idx - b.idx).slice(1)) {
      const migrationSql = readFileSync(
        join(MIGRATIONS_DIR, `${tag}.sql`),
        "utf8",
      )
      for (const statement of migrationSql.split("--> statement-breakpoint")) {
        if (statement.trim() !== "") pre.exec(statement)
      }
    }

    expect(
      pre
        .prepare(
          `SELECT uid, display_uid, source_order, title, color, group_color,
                  starts_at, ends_at, exported_at, location, description, all_day,
                  teachers, tags, fields, type, user_calendar_id
           FROM calendar_events
           ORDER BY uid, user_calendar_id`,
        )
        .all(),
    ).toEqual(beforeEvents)
    expect(
      pre.prepare("SELECT * FROM activity_logs ORDER BY id").all(),
    ).toEqual(beforeLogs)

    const rows = pre
      .prepare(
        `SELECT uid, display_uid, user_calendar_id, is_preferred
         FROM calendar_events
         ORDER BY uid, user_calendar_id`,
      )
      .all()
    expect(rows).toEqual([
      {
        uid: "hidden-vs-orphan",
        display_uid: null,
        user_calendar_id: "cal-hidden",
        is_preferred: 1,
      },
      {
        uid: "hidden-vs-orphan",
        display_uid: null,
        user_calendar_id: "cal-orphan",
        is_preferred: 0,
      },
      {
        uid: "reused",
        display_uid: "class-a",
        user_calendar_id: "cal-visible-1",
        is_preferred: 1,
      },
      {
        uid: "reused",
        display_uid: "class-b",
        user_calendar_id: "cal-visible-2",
        is_preferred: 1,
      },
      {
        uid: "shared",
        display_uid: null,
        user_calendar_id: "cal-hidden",
        is_preferred: 0,
      },
      {
        uid: "shared",
        display_uid: null,
        user_calendar_id: "cal-visible-1",
        is_preferred: 0,
      },
      {
        uid: "shared",
        display_uid: null,
        user_calendar_id: "cal-visible-2",
        is_preferred: 1,
      },
    ])
  } finally {
    pre.close()
  }
})
