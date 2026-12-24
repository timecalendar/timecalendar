/** @jest-environment ./jest/node-environment.js */

import { performance } from "node:perf_hooks"

import { calendarEvents, checklistItems, db, eq } from "@/db"
import { commitSync } from "@/features/calendar/data/sync/repository"
import {
  clearAppDatabase,
  migrateAppDatabase,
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
import { readTasks } from "./tasks"

jest.mock("expo-sqlite", () =>
  jest.requireActual<object>("@/test-support/node-expo-sqlite"),
)
jest.unmock("drizzle-orm/expo-sqlite")
jest.unmock("drizzle-orm/expo-sqlite/migrator")

let database: NodeExpoDatabase

beforeAll(async () => {
  database = await migrateAppDatabase()
})

beforeEach(() => {
  clearAppDatabase(database)
})

describe("readTasks", () => {
  it("reads nothing again until something changes", () => {
    insertOldTask("a", "C-1")
    const book = readTasks()
    expect(readTasks()).toBe(book)
    db.update(checklistItems).set({ isChecked: true }).run()
    expect(readTasks()).not.toBe(book)
    expect(readTasks().tasks[0]?.item.isChecked).toBe(true)
  })

  it("gives the class and the event of each task with it", () => {
    insertCalendars("cal-1")
    insertPersonalEvent(" pers-1 ")
    insertPersonalEvent("pers-2")
    db.insert(calendarEvents)
      .values([classRow({ uid: "C-1" }), classRow({ uid: "C-2" })])
      .run()
    insertOldTask("a", "C-1")
    insertOldTask("b", "pers-1")
    const { classRows, eventRows } = readTasks()
    expect(classRows.map(({ uid }) => uid)).toEqual(["C-1"])
    expect(eventRows.map(({ uid }) => uid)).toEqual([" pers-1 "])
  })

  it("keeps a task whose owner cannot be read, on no class and beside the others", () => {
    insertCalendars("cal-1")
    db.insert(calendarEvents)
      .values(classRow({ uid: "C-1" }))
      .run()
    insertPersonalEvent("C-1")
    insertOldTask("a", "C-1")
    insertOldTask("other", "C-1")
    saveTaskOwnersAtStart()
    for (const owner of [
      "null",
      "true",
      "{",
      '{"class":{}}',
      '{"class":null}',
      '{"class":{"uid":"C-1","titleKey":{"toString":0},"start":"2026-10-05T06:00:00Z"}}',
      "{}",
    ]) {
      db.update(checklistItems)
        .set({ owner })
        .where(eq(checklistItems.uuid, "a"))
        .run()
      saveTaskOwnersAtStart()
      const places = readTasks().tasks.map(({ item, place }) => [
        item.uuid,
        place,
      ])
      expect(places).toEqual([
        ["other", 1],
        ["a", "notFound"],
      ])
      expect(readTaskRows().get("a")?.owner).toBe(owner)
    }
  })
})

describe("with 5,000 classes and 500 tasks", () => {
  const CLASSES = 5000
  const start = (index: number) =>
    new Date(Date.UTC(2026, 8, 1, 6) + index * 3_600_000).toISOString()
  const rows = (prefix: string) =>
    Array.from({ length: CLASSES }, (_, index) =>
      classRow({
        uid: `${prefix}-${index}`,
        title: `Subject ${index % 40}`,
        start: start(index),
      }),
    )

  function measure(run: () => void): number {
    const from = performance.now()
    run()
    return performance.now() - from
  }

  it("reads the timetable once for all the tasks, and not at all for a tick", async () => {
    insertCalendars("cal-1")
    await commitSync(rows("OLD"))
    for (let index = 0; index < 500; index += 1)
      insertOldTask(`t${index}`, `OLD-${index * 10}`)
    saveTaskOwnersAtStart()
    await commitSync(rows("NEW"))

    let timetableReads = 0
    database.onExecute = (source) => {
      if (/^select [^;]* from "calendar_events"$/iu.test(source))
        timetableReads += 1
    }
    const search = measure(() => readTasks())
    expect(timetableReads).toBe(1)
    const places = readTasks().tasks.map(({ place }) => place)
    expect(places).toEqual(Array(500).fill(2))

    timetableReads = 0
    db.update(checklistItems).set({ isChecked: true }).run()
    const tick = measure(() => readTasks())
    expect(timetableReads).toBe(0)
    // Generous: it only stops a search that grows with tasks times classes.
    expect(search).toBeLessThan(2000)
    expect(tick).toBeLessThan(1000)
  })
})
