/** @jest-environment ./jest/node-environment.js */

import { calendarEvents, db, sql } from "@/db"
import migrations from "@/db/migrations/migrations"
import { commitSync } from "@/features/calendar/data/sync/repository"
import {
  clearAppDatabase,
  migrateAppDatabase,
  migrationsUpTo,
} from "@/test-support/app-database"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"
import {
  classRow,
  insertCalendars,
  insertOldTask,
  insertPersonalEvent,
  readTaskRows,
} from "@/test-support/task-database"

import { saveTaskOwnersAtStart } from "./class-copies"
import { saveTaskPositionsAtStart } from "./first-positions"
import { importTasks } from "./import"
import { reorderTasks } from "./repository"
import { readTasks } from "./tasks"

// A phone full of tasks takes the update, goes back to the version before, and takes
// the update again. The version before is played by the SQL it runs: it knows neither
// the copies nor the positions, and its refresh replaces the classes at once.

jest.mock("expo-sqlite", () =>
  jest.requireActual<object>("@/test-support/node-expo-sqlite"),
)
jest.unmock("drizzle-orm/expo-sqlite")
jest.unmock("drizzle-orm/expo-sqlite/migrator")

const TASKS = 500

let database: NodeExpoDatabase

// 100 classes with three tasks each, 50 classes that are gone with two, 25 events of
// the student with four.
const kindOf = (index: number): "class" | "gone" | "event" =>
  index < 300 ? "class" : index < 400 ? "gone" : "event"

const eventOf = (index: number): string =>
  ({
    class: `C-${index % 100}`,
    gone: `GONE-${index % 50}`,
    event: `pers-${index % 25}`,
  })[kindOf(index)]

const classRows = (prefix: string, hours = 0) =>
  Array.from({ length: 100 }, (_, index) =>
    classRow({
      uid: `${prefix}-${index}`,
      title: `Subject ${index}`,
      start: new Date(Date.UTC(2026, 9, 5 + index, 6 + hours)).toISOString(),
    }),
  )

function fillAsBefore(): void {
  insertCalendars("cal-1")
  refreshAsBefore(classRows("C"))
  for (let index = 0; index < 25; index += 1)
    insertPersonalEvent(`pers-${index}`)
  for (let index = 0; index < TASKS; index += 1)
    insertOldTask(`t${index}`, eventOf(index), index)
}

function refreshAsBefore(rows: ReturnType<typeof classRow>[]): void {
  db.transaction((tx) => {
    tx.delete(calendarEvents)
      .where(sql`1 = 1`)
      .run()
    for (let index = 0; index < rows.length; index += 50)
      tx.insert(calendarEvents)
        .values(rows.slice(index, index + 50))
        .run()
  })
}

/** What the student wrote, read with the columns that every version has. */
const oldColumns = () =>
  new Map(
    (
      database.getAllSync(
        "SELECT uuid, content, is_checked, created_at, updated_at FROM checklist_items",
      ) as { uuid: string; is_checked: number }[]
    ).map((row) => [row.uuid, row]),
  )

function countPlaces(): Record<string, number> {
  const counts: Record<string, number> = {}
  for (const { place } of readTasks().tasks)
    counts[place] = (counts[place] ?? 0) + 1
  return counts
}

async function startUpdatedApp(): Promise<void> {
  await migrateAppDatabase()
  saveTaskOwnersAtStart()
  saveTaskPositionsAtStart()
}

const hasOwnerColumn = () =>
  database.sqlite
    .prepare(
      "SELECT 1 FROM pragma_table_info('checklist_items') WHERE name = 'owner'",
    )
    .get() !== undefined

// In this order: the file has one database, and it cannot lose a migration.
describe.each([
  ["an older build, before the new columns", 8, false],
  ["the build before", migrations.journal.entries.length, true],
])("a phone on %s", (_name, count, knowsColumns) => {
  beforeEach(async () => {
    database = await migrateAppDatabase(db, migrationsUpTo(count))
    if (hasOwnerColumn() !== knowsColumns) throw new Error("Not that build")
    clearAppDatabase(database)
    fillAsBefore()
  })

  it(`keeps its ${TASKS} tasks through the update, twice, and the way back`, async () => {
    const before = oldColumns()
    expect(before.size).toBe(TASKS)

    await startUpdatedApp()
    const updated = readTaskRows()
    await startUpdatedApp()
    expect(readTaskRows()).toEqual(updated)
    expect(oldColumns()).toEqual(before)
    expect(countPlaces()).toEqual({ 1: 300, notFound: 100, personalEvent: 100 })

    // The school makes every class again an hour later: nothing can tell which is
    // which with another id and another time, so the tasks say where they were.
    await commitSync(classRows("NEW", 1))
    expect(countPlaces()).toEqual({ notFound: 400, personalEvent: 100 })
    await commitSync(classRows("NEW"))
    expect(countPlaces()).toEqual({ 2: 300, notFound: 100, personalEvent: 100 })

    // Back on the build before, that refreshes, adds a task and orders a list.
    refreshAsBefore(classRows("NEW"))
    insertOldTask("late", "NEW-0", 1)
    database.runSync(
      `UPDATE checklist_items SET is_checked = 1 WHERE uuid = 't0'`,
    )
    database.runSync(
      `UPDATE checklist_items SET "order" = 0 WHERE uuid = 't476'`,
    )

    // And the update again.
    await startUpdatedApp()
    await commitSync(classRows("LAST"))
    expect(readTaskRows().size).toBe(TASKS + 1)
    expect(countPlaces()).toEqual({ 2: 301, notFound: 100, personalEvent: 100 })
    expect(oldColumns().get("t0")?.is_checked).toBe(1)
    expect(readTasks().byEvent.get("LAST-0")).toHaveLength(4)
    expect(uuidsOf("pers-1")).toEqual(["t476", "t401", "t426", "t451"])
  })
})

const uuidsOf = (event: string) =>
  readTasks()
    .byEvent.get(event)
    ?.map(({ item }) => item.uuid)

it("keeps the order an older version gave, and orders from there", async () => {
  database = await migrateAppDatabase()
  clearAppDatabase(database)
  insertCalendars("cal-1")
  refreshAsBefore(classRows("C"))
  for (const [order, uuid] of ["a", "b", "c"].entries())
    insertOldTask(uuid, "C-0", order + 1)
  await startUpdatedApp()
  reorderTasks("C-0", ["c", "a", "b"])

  const setOrder = (uuid: string, order: number) =>
    database.runSync(
      `UPDATE checklist_items SET "order" = ? WHERE uuid = ?`,
      order,
      uuid,
    )
  for (const [order, uuid] of ["b", "c", "a"].entries())
    setOrder(uuid, order + 1)

  await startUpdatedApp()
  expect(uuidsOf("C-0")).toEqual(["b", "c", "a"])
  reorderTasks("C-0", ["b", "a", "c"])
  expect(uuidsOf("C-0")).toEqual(["b", "a", "c"])
})

it(`keeps ${TASKS} tasks of the old app through its first refresh`, async () => {
  database = await migrateAppDatabase()
  clearAppDatabase(database)
  insertCalendars("cal-1")
  for (let index = 0; index < 25; index += 1)
    insertPersonalEvent(`pers-${index}`)
  db.transaction((tx) =>
    importTasks(
      tx,
      Array.from({ length: TASKS }, (_, index) => ({
        uuid: `t${index}`,
        eventUid: eventOf(index),
        text: `Task ${index}`,
        done: index % 2 === 0,
        order: index,
        createdAt: null,
        updatedAt: null,
      })),
    ),
  )
  await startUpdatedApp()
  expect(countPlaces()).toEqual({ notFound: 400, personalEvent: 100 })

  await commitSync(classRows("C"))
  await startUpdatedApp()
  expect(countPlaces()).toEqual({ 1: 300, notFound: 100, personalEvent: 100 })
  await commitSync(classRows("NEW"))
  expect(countPlaces()).toEqual({ 2: 300, notFound: 100, personalEvent: 100 })
  expect(uuidsOf("NEW-1")).toEqual(["t1", "t101", "t201"])
})
