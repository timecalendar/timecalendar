/** @jest-environment ./jest/node-environment.js */

import { readFileSync } from "node:fs"
import { join } from "node:path"
import { DatabaseSync } from "node:sqlite"

// The data-incident gate for `mobile/src/db/` (TIM-396). `migrate.test.ts` proves
// the RUNNER WIRING against the suite-wide expo-sqlite/drizzle mocks — it cannot
// prove that the committed SQL applies to a real database, because expo-sqlite has
// no off-device JS. That is not enough for a table addition: the thing that must be
// true is that the new migration applies cleanly to a database that ALREADY HAS the
// other tables WITH ROWS IN THEM, which is the upgrade every installed device takes.
//
// Node 24 (pinned by .nvmrc, the version CI runs) ships `node:sqlite`, so this file
// reads the committed `.sql` files and `meta/_journal.json` from disk and applies
// them to an in-memory DatabaseSync. It runs under the `node` test environment
// (docblock above) because the jest-expo default environment is react-native.
//
// Read from disk with `fs` rather than `import`: the `.sql` files are imported
// through a Metro transformer the app has and Jest does not.
//
// The honest boundary: this executes the committed STATEMENTS, not
// drizzle-orm/expo-sqlite/migrator's bookkeeping (that stays covered by
// migrate.test.ts and by the on-device app launch). `node:sqlite` is experimental
// on Node 24 and prints an ExperimentalWarning, which is why it is confined to this
// one file — a future Node bump can only break here.

interface JournalEntry {
  idx: number
  tag: string
}

const MIGRATIONS_DIR = join(__dirname, "migrations")

const journal = JSON.parse(
  readFileSync(join(MIGRATIONS_DIR, "meta", "_journal.json"), "utf8"),
) as { entries: JournalEntry[] }

const entries = [...journal.entries].sort((a, b) => a.idx - b.idx)

const sqlOf = (entry: JournalEntry): string =>
  readFileSync(join(MIGRATIONS_DIR, `${entry.tag}.sql`), "utf8")

// Drizzle separates statements with `--> statement-breakpoint`; DatabaseSync.exec
// would accept the whole file, but splitting keeps a failure attributable to one
// statement.
const applyEntry = (database: DatabaseSync, entry: JournalEntry): void => {
  for (const statement of sqlOf(entry).split("--> statement-breakpoint")) {
    if (statement.trim() !== "") database.exec(statement)
  }
}

// Locate the Activity migration by scanning for the SQL that creates the table,
// NOT by a hard-coded journal index — a later migration must not silently change
// what the upgrade-path test proves.
const activityEntry = entries.find((entry) =>
  /CREATE TABLE\s+`activity_logs`/i.test(sqlOf(entry)),
)

const tableNames = (database: DatabaseSync): string[] =>
  (
    database
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
      .all() as { name: string }[]
  ).map((row) => row.name)

const indexNames = (database: DatabaseSync): string[] =>
  (
    database
      .prepare("SELECT name FROM sqlite_master WHERE type = 'index'")
      .all() as { name: string }[]
  ).map((row) => row.name)

const columnNames = (database: DatabaseSync, table: string): string[] =>
  (database.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[])
    .map((row) => row.name)
    .sort()

let db: DatabaseSync

beforeEach(() => {
  db = new DatabaseSync(":memory:")
})

afterEach(() => {
  db.close()
})

it("has an Activity migration in the committed journal", () => {
  expect(activityEntry).toBeDefined()
})

describe("fresh install", () => {
  beforeEach(() => {
    for (const entry of entries) applyEntry(db, entry)
  })

  it("creates the Activity tables with the expected columns", () => {
    expect(tableNames(db)).toEqual(
      expect.arrayContaining(["activity_logs", "activity_state"]),
    )
    expect(columnNames(db, "activity_logs")).toEqual([
      "calendar_id",
      "calendar_name",
      "change_json",
      "created_at",
      "id",
      "updated_at",
    ])
    expect(columnNames(db, "activity_state")).toEqual([
      "id",
      "last_read_at",
      "last_successful_refresh_at",
      "older_page_complete",
      "older_page_cursor",
      "unread_count",
    ])
  })

  it("creates both Activity indexes", () => {
    expect(indexNames(db)).toEqual(
      expect.arrayContaining([
        "activity_logs_created_at_idx",
        "activity_logs_calendar_id_idx",
      ]),
    )
  })

  it("seeds no activity_state row (a missing row reads as the defaults)", () => {
    const [count] = db
      .prepare("SELECT COUNT(*) AS n FROM activity_state")
      .all() as { n: number }[]
    expect(count?.n).toBe(0)
  })
})

// The test that matters: the path a device with the app already installed takes.
describe("upgrade from an existing installed database", () => {
  const seeds: { table: string; sql: string }[] = [
    {
      table: "personal_events",
      sql: `INSERT INTO personal_events (uid, title, color, starts_at, ends_at, exported_at, location, description)
            VALUES ('pe-1', 'Study group', '#1E88E5', '2026-06-16T09:00:00.000Z', '2026-06-16T10:00:00.000Z', '2026-06-15T08:00:00.000Z', 'Library', 'Bring notes')`,
    },
    {
      table: "user_calendars",
      sql: `INSERT INTO user_calendars (id, token, name, school_name, school_id, last_updated_at, created_at, visible)
            VALUES ('cal-1', 'tok-1', 'L3 Informatique', 'Université', 'school-1', '2026-06-16T09:00:00.000Z', '2026-06-01T09:00:00.000Z', 1)`,
    },
    {
      table: "calendar_events",
      sql: `INSERT INTO calendar_events (uid, title, color, group_color, starts_at, ends_at, exported_at, location, description, all_day, teachers, tags, fields, type, user_calendar_id)
            VALUES ('ev-1', 'Algorithms', '#1E88E5', '#0D47A1', '2026-06-16T09:00:00.000Z', '2026-06-16T10:30:00.000Z', '2026-06-15T08:00:00.000Z', 'Room A1', 'Lecture', 0, '["Dr. Ada"]', '[]', NULL, 'cm', 'cal-1')`,
    },
    {
      table: "checklist_items",
      sql: `INSERT INTO checklist_items (uuid, event_uid, content, is_checked, "order", created_at, updated_at, deleted_at)
            VALUES ('ck-1', 'ev-1', 'Bring the lab coat', 0, 1, '2026-06-15T08:00:00.000Z', NULL, NULL)`,
    },
  ]

  // Everything committed BEFORE the Activity migration — i.e. the schema an
  // already-installed device is sitting on.
  const priorEntries = entries.filter((entry) => entry.idx < activityEntry!.idx)

  beforeEach(() => {
    for (const entry of priorEntries) applyEntry(db, entry)
    for (const seed of seeds) db.exec(seed.sql)
  })

  it("upgrades the v4 class cache without changing the existing payload or task", () => {
    const shared = entries.find(({ tag }) => tag.endsWith("_shared_classes"))!
    for (const entry of entries.slice(activityEntry!.idx, shared.idx))
      applyEntry(db, entry)
    const event = db.prepare("SELECT * FROM calendar_events").get()
    const task = db.prepare("SELECT * FROM checklist_items").get()
    applyEntry(db, shared)
    expect(db.prepare("SELECT * FROM calendar_events").get()).toEqual({
      ...event,
      display_uid: null,
      source_order: 0,
    })
    expect(db.prepare("SELECT * FROM checklist_items").get()).toEqual(task)
    expect(indexNames(db)).toContain("calendar_events_range_idx")
    // Also accepts writes by an older bundle, with no display metadata.
    const insert = seeds.find(({ table }) => table === "calendar_events")!.sql
    db.exec(insert.replace("cal-1", "cal-2"))
    expect(() => db.exec(insert)).toThrow(/UNIQUE/)
    expect(db.prepare("PRAGMA integrity_check").get()).toEqual({
      integrity_check: "ok",
    })
  })

  it("applies without throwing on a database that already holds rows", () => {
    expect(() => applyEntry(db, activityEntry!)).not.toThrow()
  })

  it("adds the Activity tables and indexes to the existing schema", () => {
    applyEntry(db, activityEntry!)

    expect(tableNames(db)).toEqual(
      expect.arrayContaining(["activity_logs", "activity_state"]),
    )
    expect(indexNames(db)).toEqual(
      expect.arrayContaining([
        "activity_logs_created_at_idx",
        "activity_logs_calendar_id_idx",
      ]),
    )
  })

  it("leaves every pre-existing row present and unchanged", () => {
    const before = seeds.map((seed) => ({
      table: seed.table,
      rows: db.prepare(`SELECT * FROM ${seed.table}`).all(),
    }))

    applyEntry(db, activityEntry!)

    for (const snapshot of before) {
      expect(snapshot.rows).toHaveLength(1)
      expect(db.prepare(`SELECT * FROM ${snapshot.table}`).all()).toEqual(
        snapshot.rows,
      )
    }
  })
})

describe("additive-only", () => {
  const existingTables = [
    "personal_events",
    "user_calendars",
    "calendar_events",
    "checklist_items",
  ]

  it("neither drops nor alters any pre-existing table", () => {
    const sql = sqlOf(activityEntry!)

    expect(sql).not.toMatch(/DROP\s+TABLE/i)
    for (const table of existingTables) {
      expect(sql).not.toMatch(
        new RegExp(`ALTER\\s+TABLE\\s+\`?${table}\``, "i"),
      )
    }
  })

  it("creates only the two Activity tables", () => {
    const created = [...sqlOf(activityEntry!).matchAll(/CREATE TABLE `(\w+)`/g)]
    expect(created.map((match) => match[1])).toEqual([
      "activity_logs",
      "activity_state",
    ])
  })
})

// The calendar read-path indexes: additive CREATE INDEX statements only, so an
// installed database keeps every row and gains the indexes the window range
// scans and the checklist progress read use.
describe("calendar read-path indexes", () => {
  const indexEntry = entries.find((entry) =>
    /CREATE INDEX\s+`calendar_events_range_idx`/i.test(sqlOf(entry)),
  )
  const expected = [
    "calendar_events_range_idx",
    "checklist_items_event_uid_idx",
    "personal_events_range_idx",
  ]

  it("is a committed migration made only of CREATE INDEX statements", () => {
    expect(indexEntry).toBeDefined()
    const statements = sqlOf(indexEntry!)
      .split("--> statement-breakpoint")
      .map((statement) => statement.trim())
      .filter((statement) => statement !== "")
    expect(statements).toHaveLength(3)
    for (const statement of statements) {
      expect(statement).toMatch(/^CREATE INDEX /)
    }
  })

  it("applies over a populated database, keeping rows and adding the indexes", () => {
    for (const entry of entries.filter((e) => e.idx < indexEntry!.idx)) {
      applyEntry(db, entry)
    }
    db.exec(
      `INSERT INTO calendar_events (uid, title, color, group_color, starts_at, ends_at, exported_at, location, description, all_day, teachers, tags, fields, type, user_calendar_id)
       VALUES ('ev-1', 'Algorithms', '#1E88E5', '#0D47A1', '2026-06-16T09:00:00.000Z', '2026-06-16T10:30:00.000Z', '2026-06-15T08:00:00.000Z', NULL, NULL, 0, '[]', '[]', NULL, 'cm', 'cal-1')`,
    )
    db.exec(
      `INSERT INTO checklist_items (uuid, event_uid, content, is_checked, "order") VALUES ('ck-1', 'ev-1', 'Lab coat', 0, 1)`,
    )

    expect(() => applyEntry(db, indexEntry!)).not.toThrow()
    expect(indexNames(db)).toEqual(expect.arrayContaining(expected))
    expect(
      db.prepare("SELECT COUNT(*) AS n FROM calendar_events").all(),
    ).toEqual([{ n: 1 }])
    expect(
      db.prepare("SELECT COUNT(*) AS n FROM checklist_items").all(),
    ).toEqual([{ n: 1 }])
  })

  it("serves the window range scan from the calendar_events index", () => {
    for (const entry of entries) applyEntry(db, entry)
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
})

// Subject customization (F1-3): one additive CREATE TABLE. Located by its SQL,
// not a journal index, like the Activity migration above. The upgrade path is
// the one that matters — a device already holding synced events, checklists
// and Activity rows gains the table with every row intact.
describe("subject_overrides migration", () => {
  const subjectEntry = entries.find((entry) =>
    /CREATE TABLE\s+`subject_overrides`/i.test(sqlOf(entry)),
  )

  it("is a committed migration that only creates subject_overrides", () => {
    expect(subjectEntry).toBeDefined()
    const sql = sqlOf(subjectEntry!)
    expect(sql).not.toMatch(/DROP\s+TABLE|ALTER\s+TABLE/i)
    expect([...sql.matchAll(/CREATE TABLE `(\w+)`/g)].map((m) => m[1])).toEqual(
      ["subject_overrides"],
    )
  })

  it("creates the table with the expected columns and primary key", () => {
    for (const entry of entries.filter((e) => e.idx <= subjectEntry!.idx))
      applyEntry(db, entry)

    expect(columnNames(db, "subject_overrides")).toEqual([
      "custom_color",
      "custom_title",
      "emoji",
      "normalized_key",
      "note",
      "raw_title",
      "updated_at",
    ])
    const pk = (
      db.prepare("PRAGMA table_info(subject_overrides)").all() as {
        name: string
        pk: number
        notnull: number
      }[]
    ).filter((column) => column.pk === 1 || column.notnull === 1)
    expect(pk.map((c) => [c.name, c.pk, c.notnull])).toEqual([
      ["normalized_key", 1, 1],
      ["raw_title", 0, 1],
      ["updated_at", 0, 1],
    ])
  })

  it("applies over a populated database and keeps every row", () => {
    for (const entry of entries.filter((e) => e.idx < subjectEntry!.idx)) {
      applyEntry(db, entry)
    }
    db.exec(
      `INSERT INTO calendar_events (uid, title, color, group_color, starts_at, ends_at, exported_at, location, description, all_day, teachers, tags, fields, type, user_calendar_id)
       VALUES ('ev-1', 'INF3042_GR2_TD_S1', '#1E88E5', '#0D47A1', '2026-06-16T09:00:00.000Z', '2026-06-16T10:30:00.000Z', '2026-06-15T08:00:00.000Z', NULL, NULL, 0, '[]', '[]', NULL, 'td', 'cal-1')`,
    )
    db.exec(
      `INSERT INTO activity_logs (id, calendar_id, calendar_name, change_json, created_at, updated_at)
       VALUES ('log-1', 'cal-1', 'L3', '{}', '2026-06-15T08:00:00.000Z', '2026-06-15T08:00:00.000Z')`,
    )
    const before = db.prepare("SELECT * FROM calendar_events").all()

    expect(() => applyEntry(db, subjectEntry!)).not.toThrow()

    expect(db.prepare("SELECT * FROM calendar_events").all()).toEqual(before)
    expect(db.prepare("SELECT COUNT(*) AS n FROM activity_logs").all()).toEqual(
      [{ n: 1 }],
    )
    expect(
      db.prepare("SELECT COUNT(*) AS n FROM subject_overrides").all(),
    ).toEqual([{ n: 0 }])
  })

  it("rejects a second row for the same normalized key", () => {
    for (const entry of entries) applyEntry(db, entry)
    const insert = `INSERT INTO subject_overrides (normalized_key, raw_title, updated_at)
                    VALUES ('inf3042', 'INF3042', '2026-12-11T08:00:00.000Z')`
    db.exec(insert)
    expect(() => db.exec(insert)).toThrow(/UNIQUE|PRIMARY KEY/i)
  })
})
