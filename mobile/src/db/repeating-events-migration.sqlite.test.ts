/** @jest-environment ./jest/node-environment.js */

import { queueEdit } from "@timecalendar/client-core/sync/engine"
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
import { SIGNED_IN } from "@/test-support/sync-memory"

import migrations from "./migrations/migrations"
import { createWriters } from "./writers"

// The update that gives an event that repeats its place, on a real file, with the app's
// own migrator. The version before says "format 1": it keeps the rule, the name of a date
// and the marks beside the events, and shows nothing of them.

jest.mock("expo-crypto", () => ({ randomUUID: () => crypto.randomUUID() }))
jest.mock("expo-sqlite", () =>
  jest.requireActual<object>("@/test-support/node-expo-sqlite"),
)
jest.unmock("drizzle-orm/expo-sqlite")
jest.unmock("drizzle-orm/expo-sqlite/migrator")

const indexOf = (end: string) =>
  migrations.journal.entries.findIndex(({ tag }) => tag.endsWith(end))
const REPEATING_EVENTS = indexOf("_repeating_events")
/** Version 3, in the stores: before the accounts. */
const released = migrationsUpTo(indexOf("_cloud_sync"))
const formatOne = migrationsUpTo(REPEATING_EVENTS)

const AT = "2027-01-11T08:00:00.000Z"
const END = "2027-01-11T10:00:00.000Z"
const RULE = {
  every: 1,
  from: "2027-01-11",
  shift: 0,
  unit: "week",
  until: null,
  weekdays: null,
  zone: "Europe/Paris",
}
const DATE = { day: "2027-01-18", event: "series" }
const MARK = { date: { day: "2027-01-25", event: "series" }, hidden: true }

let folder: string
let open: NodeExpoDatabase | undefined

const appDatabase = (database: NodeExpoDatabase) =>
  drizzle(database as unknown as Parameters<typeof drizzle>[0])

/** Starts the app: opens the file, then applies the bundle of that version. */
async function start(bundle: typeof migrations): Promise<NodeExpoDatabase> {
  open?.sqlite.close()
  open = new NodeExpoDatabase(join(folder, "timecalendar.db"))
  await migrateAppDatabase(appDatabase(open), bundle)
  return open
}

const writersOf = (database: NodeExpoDatabase) =>
  createWriters(appDatabase(database), queueEdit)

/** What `runMigrations` does next, before a screen or the sync reads anything. */
async function startThisVersion() {
  const database = await start(migrations)
  const writers = writersOf(database)
  const refused = writers.placeLearnedFields(new Date("2027-01-02T08:00:00Z"))
  return { database, refused, ...writers }
}

/** As a version before writes them: it names its columns. */
function insertEvents(
  { sqlite }: NodeExpoDatabase,
  rows: readonly (readonly [uid: string, title: string])[],
) {
  const statement = sqlite.prepare(
    `INSERT INTO personal_events (uid, title, color, starts_at, ends_at, exported_at, description)
     VALUES (?, ?, '#1E88E5', '${AT}', '${END}', '${AT}', ?)`,
  )
  for (const [uid, title] of rows) statement.run(uid, title, `Notes ${title}`)
}

function keepUnknown(
  { sqlite }: NodeExpoDatabase,
  rows: readonly (readonly [string, string, object, boolean])[],
) {
  const statement = sqlite.prepare("INSERT INTO sync_unknown VALUES (?,?,?,?)")
  for (const [kind, record, fields, whole] of rows)
    statement.run(kind, record, JSON.stringify(fields), whole ? 1 : 0)
}

/** A phone of the version before, in an account that has a series. */
function seedSeries(database: NodeExpoDatabase): void {
  insertEvents(database, [
    ["series", "Basket 🏀"],
    ["changed", "Match"],
    ["alone", "Dentiste"],
  ])
  keepUnknown(database, [
    ["personalEvent", "series", { repeat: RULE }, false],
    ["personalEvent", "changed", { partOf: DATE }, false],
    ["dateMark", "mark", MARK, true],
    ["deck", "deck-1", { front: "Q" }, true],
  ])
  database.sqlite
    .prepare("INSERT INTO sync_state (id, memory) VALUES (1, ?)")
    .run(JSON.stringify(SIGNED_IN))
}

const time = {
  startsAt: "2027-01-11T08:00:00Z",
  endsAt: "2027-01-11T10:00:00Z",
}
const event = (title: string, more: object = {}) => ({
  title,
  color: "#1E88E5",
  time,
  description: `Notes ${title}`,
  ...more,
})
/** All that the account has, by record. */
const ALL = {
  series: event("Basket 🏀", { repeat: RULE }),
  changed: event("Match", { partOf: DATE }),
  alone: event("Dentiste"),
  mark: MARK,
  "deck-1": { front: "Q" },
}

const readAll = async ({
  syncStorage,
}: Pick<ReturnType<typeof createWriters>, "syncStorage">) => {
  const { records } = await syncStorage.read("all")
  return Object.fromEntries(records.map((one) => [one.record, one.fields]))
}

/** The table as the version before reads it: without what this one adds. */
const eventsBefore = (database: NodeExpoDatabase) =>
  dump(database).personal_events!.map((row) => {
    const { repeat, part_of, ...before } = row as Record<string, unknown>
    return { before, added: [repeat, part_of] }
  })

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), "repeating-events-migration-"))
})
afterEach(() => {
  open?.sqlite.close()
  open = undefined
  rmSync(folder, { recursive: true, force: true })
})

it("only adds: a table, two indexes and two columns that accept null", () => {
  const statements = migrations.migrations[
    `m${String(REPEATING_EVENTS).padStart(4, "0")}`
  ]!.split("--> statement-breakpoint").map((statement) => statement.trim())
  for (const statement of statements)
    expect(statement).toMatch(
      /^CREATE TABLE `date_marks`|^CREATE INDEX `personal_events_(repeat|part_of)_idx`|^ALTER TABLE `personal_events` ADD `(repeat|part_of)` text;$/u,
    )
  expect(statements).toHaveLength(5)
})

it("changes no event of the released app, and says nothing new about them", async () => {
  const database = await start(released)
  insertEvents(database, [
    ["  event-1 ", "Révision 📚"],
    ["event-2", 'Lire "la fiche"\nles notes'],
  ])
  const { personal_events: rows } = dump(database)
  const { database: after } = await startThisVersion()
  expect(eventsBefore(after)).toEqual(
    rows!.map((row) => ({
      before: { ...row, exam: null, field_states: null },
      added: [null, null],
    })),
  )
  expect(dump(after)).toMatchObject({ date_marks: [], sync_unknown: [] })
})

describe("a phone that kept a series as unknown", () => {
  beforeEach(async () => seedSeries(await start(formatOne)))

  it("has the rule, the changed date and the mark in their place at the first start", async () => {
    const phone = await startThisVersion()
    expect(phone.refused).toEqual([])
    const after = dump(phone.database)
    expect(after.personal_events).toMatchObject([
      { uid: "series", repeat: JSON.stringify(RULE), part_of: null },
      { uid: "changed", repeat: null, part_of: JSON.stringify(DATE) },
      { uid: "alone", repeat: null, part_of: null },
    ])
    expect(after.date_marks).toEqual([
      { id: "mark", ...MARK.date, hidden: 1, field_states: null },
    ])
    // This version does not know a deck either.
    expect(after.sync_unknown).toMatchObject([{ kind: "deck" }])
    expect(await readAll(phone)).toEqual(ALL)
  })

  it("still sends the edits that waited, and says nothing about the rule", async () => {
    open!.sqlite.exec(
      `INSERT INTO sync_queue (change_id, kind, record, action, fields, at, seen, replaces, refused)
       VALUES ('change-1', 'personalEvent', 'series', 'set', '["title"]', '${AT}', 3, '[]', '[]'),
              ('change-2', 'personalEvent', 'gone', 'delete', '[]', '${AT}', 3, '[]', '[]')`,
    )
    const before = dump(open!).sync_queue
    const phone = await startThisVersion()
    expect(dump(phone.database).sync_queue).toEqual(before)
    const { queue, memory } = await phone.syncStorage.read([])
    expect(queue).toMatchObject([
      { id: "change-1", record: "series", action: "set", fields: ["title"] },
      { id: "change-2", record: "gone", action: "delete" },
    ])
    expect(memory).toEqual(SIGNED_IN)
  })

  it("does nothing the second time", async () => {
    const once = dump((await startThisVersion()).database)
    expect(dump((await startThisVersion()).database)).toEqual(once)
  })

  it("loses nothing when the update stops half way, then finishes", async () => {
    const before = dump(open!)
    open!.onExecute = (source) => {
      if (source.includes("ADD `part_of`")) throw new Error("disk full")
    }
    await expect(
      migrateAppDatabase(appDatabase(open!), migrations),
    ).rejects.toMatchObject({ cause: { message: "disk full" } })
    open!.onExecute = undefined
    expect(dump(open!)).toEqual(before)
    expect(await readAll(await startThisVersion())).toEqual(ALL)
  })

  it("gives a copy set aside back with its rule and its marks", async () => {
    const copy = open!.sqlite.prepare(
      "INSERT INTO set_aside_rows VALUES (?, ?, ?)",
    )
    for (const [table, rows] of Object.entries(dump(open!)))
      if (["personal_events", "sync_unknown"].includes(table))
        for (const [index, row] of rows.entries())
          copy.run(table, String(index), JSON.stringify(row))
    // The account that the phone joined then has nothing of all this.
    open!.sqlite.exec(
      `UPDATE sync_state SET set_aside_at = '${AT}';
       DELETE FROM personal_events; DELETE FROM sync_unknown`,
    )
    const phone = await startThisVersion()
    expect(await readAll(phone)).toEqual({})

    appDatabase(phone.database).transaction((tx) =>
      phone.writeOperations(tx, [{ do: "putBack" }], new Date(AT)),
    )
    expect(await readAll(phone)).toEqual(ALL)
    expect(dump(phone.database)).toMatchObject({
      date_marks: [{ id: "mark" }],
      sync_unknown: [{ kind: "deck" }],
      set_aside_rows: [],
    })
  })

  it("works with the version before again, then with this one", async () => {
    await startThisVersion()
    // The update is withdrawn. That version changes the title, and adds an event.
    const before = await start(formatOne)
    before.sqlite.exec(
      "UPDATE personal_events SET title = 'Handball' WHERE uid = 'series'",
    )
    insertEvents(before, [["new", "Cinéma"]])
    expect(await readAll(await startThisVersion())).toEqual({
      ...ALL,
      series: { ...ALL.series, title: "Handball" },
      new: event("Cinéma"),
    })
  })
})

it("updates 10,000 records, 60 series among them, without losing a text", async () => {
  const database = await start(formatOne)
  const titles = Array.from(
    { length: 10_000 },
    (_, i) => [`event-${i}`, `Révision ${i} 📚`] as const,
  )
  const inOneGo = (work: () => void) => {
    database.sqlite.exec("BEGIN")
    work()
    database.sqlite.exec("COMMIT")
  }
  inOneGo(() => {
    insertEvents(database, titles)
    keepUnknown(
      database,
      titles
        .slice(0, 60)
        .map(([uid]) => ["personalEvent", uid, { repeat: RULE }, false]),
    )
  })
  const before = dump(database).personal_events
  const phone = await startThisVersion()
  const after = eventsBefore(phone.database)
  expect(after.map((row) => row.before)).toEqual(before)
  expect(after.flatMap(({ added }) => added.filter(Boolean))).toEqual(
    Array.from({ length: 60 }, () => JSON.stringify(RULE)),
  )
  expect(dump(phone.database).sync_unknown).toEqual([])
})
