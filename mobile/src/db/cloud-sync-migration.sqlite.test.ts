/** @jest-environment ./jest/node-environment.js */

import { drizzle } from "drizzle-orm/expo-sqlite"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import {
  dump,
  migrateAppDatabase,
  migrationsUpTo,
} from "@/test-support/app-database"
import { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"

import migrations from "./migrations/migrations"
import { createRecordWriter } from "./write-records"

// The update every installed phone takes, on a real file, with the app's own
// migrator. "The previous version" is the bundle without the cloud sync entry,
// and the statements that version writes with: it names its columns.

jest.mock("expo-sqlite", () =>
  jest.requireActual<object>("@/test-support/node-expo-sqlite"),
)
jest.unmock("drizzle-orm/expo-sqlite")
jest.unmock("drizzle-orm/expo-sqlite/migrator")

const CLOUD_SYNC = migrations.journal.entries.findIndex(({ tag }) =>
  tag.endsWith("_cloud_sync"),
)
const previousVersion = migrationsUpTo(CLOUD_SYNC)
const thisVersion = migrationsUpTo(CLOUD_SYNC + 1)
/** For what this app reads and writes: it knows every column. */
const latest = migrations

const RECORDS = {
  user_calendars: 10,
  personal_events: 2000,
  checklist_items: 3500,
  subject_overrides: 490,
}

const AT = "2026-10-01T08:00:00.000Z"

let folder: string
let open: NodeExpoDatabase[] = []

/** Starts the app: opens the file, then applies the bundle of that version. */
async function start(bundle: typeof migrations): Promise<NodeExpoDatabase> {
  for (const database of open) database.sqlite.close()
  const database = new NodeExpoDatabase(join(folder, "timecalendar.db"))
  open = [database]
  await migrateAppDatabase(appDatabase(database), bundle)
  return database
}

const appDatabase = (database: NodeExpoDatabase) =>
  drizzle(database as unknown as Parameters<typeof drizzle>[0])

const recordsOf = (database: NodeExpoDatabase) =>
  createRecordWriter(appDatabase(database))

function seed({ sqlite }: NodeExpoDatabase): void {
  const insert = (
    sql: string,
    count: number,
    row: (i: number) => unknown[],
  ) => {
    const statement = sqlite.prepare(sql)
    for (let i = 0; i < count; i++)
      statement.run(...(row(i) as (string | number | null)[]))
  }
  const at = AT
  sqlite.exec("BEGIN")
  insert(
    `INSERT INTO user_calendars (id, token, name, school_name, school_id, last_updated_at, created_at, visible)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    RECORDS.user_calendars,
    (i) => [`cal-${i}`, `tok-${i}`, `L3 n°${i}`, null, null, at, at, i % 2],
  )
  insert(
    `INSERT INTO personal_events (uid, title, color, starts_at, ends_at, exported_at, location, description)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    RECORDS.personal_events,
    (i) => [
      // Padded ids of the old app are kept as they are.
      i % 100 === 0 ? `  pers-${i} ` : `pers-${i}`,
      `Révision ${i} 📚`,
      "#1E88E5",
      at,
      at,
      at,
      i % 3 === 0 ? null : `Salle ${i}`,
      i % 5 === 0 ? "" : null,
    ],
  )
  insert(
    `INSERT INTO checklist_items (uuid, event_uid, content, is_checked, "order", created_at, updated_at, deleted_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    RECORDS.checklist_items,
    (i) => [
      `task-${i}`,
      i % 2 ? `pers-${i % 2000}` : `class-${i}`,
      `Tâche ${i}`,
      i % 4 === 0 ? 1 : 0,
      (i % 7) + 1,
      at,
      null,
      i % 500 === 0 ? at : null,
    ],
  )
  insert(
    `INSERT INTO subject_overrides (normalized_key, raw_title, custom_title, custom_color, emoji, note, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    RECORDS.subject_overrides,
    (i) => [
      `inf${i}`,
      `INF${i}`,
      i % 2 ? `Algo ${i}` : null,
      null,
      "💻",
      "",
      at,
    ],
  )
  insert(
    `INSERT INTO calendar_events (uid, title, color, group_color, starts_at, ends_at, exported_at, all_day, teachers, tags, type, user_calendar_id)
     VALUES (?, ?, '#1E88E5', '#1E88E5', ?, ?, ?, 0, '[]', '[]', 'cm', ?)`,
    1000,
    (i) => [`class-${i}`, `INF${i % 490}`, at, at, at, `cal-${i % 10}`],
  )
  sqlite.exec("COMMIT")
}

/** The rows as the previous version reads them: its tables, and its columns. */
function asPreviousVersion(database: NodeExpoDatabase, columns: Columns) {
  const all = dump(database)
  return Object.fromEntries(
    Object.entries(columns).map(([table, names]) => [
      table,
      all[table]!.map((row) =>
        Object.fromEntries(
          names.map((name) => [name, (row as Record<string, unknown>)[name]]),
        ),
      ),
    ]),
  )
}

type Columns = Record<string, string[]>
const columnsOf = (database: NodeExpoDatabase): Columns =>
  Object.fromEntries(
    Object.keys(dump(database)).map((table) => [
      table,
      (
        database.sqlite.prepare(`PRAGMA table_info("${table}")`).all() as {
          name: string
        }[]
      ).map(({ name }) => name),
    ]),
  )

const appliedCount = ({ sqlite }: NodeExpoDatabase) =>
  sqlite.prepare("SELECT count(*) AS n FROM __drizzle_migrations").get()?.n

let columns: Columns
let before: ReturnType<typeof asPreviousVersion>

beforeEach(async () => {
  folder = mkdtempSync(join(tmpdir(), "cloud-sync-migration-"))
  const database = await start(previousVersion)
  seed(database)
  columns = columnsOf(database)
  before = asPreviousVersion(database, columns)
})

afterEach(() => {
  for (const database of open) database.sqlite.close()
  open = []
  rmSync(folder, { recursive: true, force: true })
})

it("only adds: tables, indexes and columns that accept null", () => {
  const { tag, idx } = migrations.journal.entries[CLOUD_SYNC]!
  expect(tag).toMatch(/_cloud_sync$/u)
  const statements = migrations.migrations[
    `m${String(idx).padStart(4, "0")}`
  ]!.split("--> statement-breakpoint").map((statement) => statement.trim())
  for (const statement of statements)
    expect(statement).toMatch(
      /^CREATE TABLE |^CREATE (UNIQUE )?INDEX |^ALTER TABLE `\w+` ADD `\w+` (text|integer);$/u,
    )
})

it("keeps the content of 6,000 records, and says nothing new about them", async () => {
  expect(Object.values(RECORDS).reduce((a, b) => a + b)).toBe(6000)
  const database = await start(thisVersion)

  expect(asPreviousVersion(database, columns)).toEqual(before)
  const after = dump(database)
  for (const [table, count] of Object.entries(RECORDS)) {
    expect(after[table]).toHaveLength(count)
    for (const row of after[table]!)
      for (const [name, value] of Object.entries(row))
        if (!columns[table]!.includes(name))
          expect([name, value]).toEqual([name, null])
  }
  for (const [table, rows] of Object.entries(after))
    if (!(table in columns)) expect([table, rows]).toEqual([table, []])
})

it("keeps every personal event, with an exam mark that nobody set", async () => {
  const database = await start(latest)
  const marks = database.sqlite
    .prepare("SELECT exam, count(*) AS n FROM personal_events GROUP BY exam")
    .all()
  expect(marks).toEqual([{ exam: null, n: RECORDS.personal_events }])
  expect(recordsOf(database).readRecord("personalEvent", "pers-1")).toEqual({
    title: "Révision 1 📚",
    color: "#1E88E5",
    time: { startsAt: AT, endsAt: AT },
    location: "Salle 1",
  })
})

it("does nothing the second time", async () => {
  const first = await start(thisVersion)
  const once = dump(first)
  const applied = appliedCount(first)

  const second = await start(thisVersion)

  expect(dump(second)).toEqual(once)
  expect(appliedCount(second)).toBe(applied)
})

it("leaves the old database whole when it stops half way, then finishes", async () => {
  const database = open[0]!
  database.onExecute = (source) => {
    if (source.includes("ALTER TABLE `user_calendars`"))
      throw new Error("disk full")
  }
  await expect(
    migrateAppDatabase(appDatabase(database), thisVersion),
  ).rejects.toMatchObject({ cause: { message: "disk full" } })
  database.onExecute = undefined
  expect(columnsOf(database)).toEqual(columns)

  expect(asPreviousVersion(await start(thisVersion), columns)).toEqual(before)
})

it("works with the previous version again, then with this one", async () => {
  let database = await start(latest)
  recordsOf(database).writeStudentEdits([
    {
      do: "change",
      kind: "personalEvent",
      record: "pers-1",
      fields: { location: null, exam: "forced" },
    },
    {
      do: "change",
      kind: "classMark",
      record: "mark-1",
      fields: { class: { uid: "class-2" }, hidden: true },
    },
    {
      do: "change",
      kind: "task",
      record: "task-1",
      fields: { position: "V" },
    },
  ])

  // The update is withdrawn: the previous version starts on this file.
  database = await start(previousVersion)
  database.sqlite.exec(`
    INSERT INTO personal_events (uid, title, color, starts_at, ends_at, exported_at, location, description)
      VALUES ('pers-1', 'Edited', '#1E88E5', 'a', 'b', 'c', 'Library', NULL)
      ON CONFLICT(uid) DO UPDATE SET title = excluded.title, location = excluded.location;
    INSERT INTO personal_events (uid, title, color, starts_at, ends_at, exported_at)
      VALUES ('pers-new', 'New', '#1E88E5', 'a', 'b', 'c');
    INSERT INTO checklist_items (uuid, event_uid, content, is_checked, "order")
      VALUES ('task-new', 'pers-1', 'New', 0, 8);
    INSERT INTO user_calendars (id, token, name, last_updated_at, created_at, visible)
      VALUES ('cal-new', 'tok-new', 'New', 'a', 'b', 1), ('cal-new-2', 'tok-new-2', 'New', 'a', 'b', 1);
    INSERT INTO subject_overrides (normalized_key, raw_title, updated_at)
      VALUES ('new', 'NEW', 'a');
    DELETE FROM checklist_items WHERE uuid = 'task-3';
  `)

  // The update comes back.
  database = await start(latest)
  const { readRecord, writeStudentEdits } = recordsOf(database)
  // The state "cleared" written before does not hide what came after.
  expect(readRecord("personalEvent", "pers-1")).toMatchObject({
    title: "Edited",
    location: "Library",
    exam: "forced",
  })
  expect(readRecord("personalEvent", "pers-new")).toEqual({
    title: "New",
    color: "#1E88E5",
    time: { startsAt: "a", endsAt: "b" },
  })
  expect(readRecord("classMark", "mark-1")).toEqual({
    class: { uid: "class-2" },
    hidden: true,
  })
  expect(readRecord("task", "task-3")).toBeUndefined()
  // A task of the previous version has no position, and comes last.
  writeStudentEdits([
    {
      do: "change",
      kind: "task",
      record: "task-1",
      fields: { position: "W" },
    },
  ])
  expect(
    database.sqlite
      .prepare(
        `SELECT uuid FROM checklist_items WHERE event_uid = 'pers-1' ORDER BY "order"`,
      )
      .all(),
  ).toEqual([{ uuid: "task-1" }, { uuid: "task-2001" }, { uuid: "task-new" }])
})
