/** @jest-environment ./jest/node-environment.js */

import { performance } from "node:perf_hooks"

import { calendarEvents, checklistItems, db, eq } from "@/db"
import { remove as removeCalendar } from "@/features/calendar-sources/data/user-calendars/repository"
import { commitSync } from "@/features/calendar/data/sync/repository"
import { recordUnknownError } from "@/firebase"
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
import { countTasksOnlyOn, readTasks } from "./tasks"
import * as timetable from "./timetable"

jest.mock("expo-sqlite", () =>
  jest.requireActual<object>("@/test-support/node-expo-sqlite"),
)
jest.unmock("drizzle-orm/expo-sqlite")
jest.unmock("drizzle-orm/expo-sqlite/migrator")
jest.mock("expo-crypto", () => ({
  randomUUID: () =>
    jest
      .requireActual<typeof import("node:crypto")>("node:crypto")
      .randomUUID(),
}))
jest.mock("@/firebase", () => ({ recordUnknownError: jest.fn() }))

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

describe("countTasksOnlyOn", () => {
  const lost = () =>
    readTasks()
      .tasks.filter(({ place }) => place === "notFound")
      .map(({ item }) => item.uuid)

  const seed = () => {
    insertCalendars("cal-1", "cal-2")
    insertPersonalEvent("pers-1")
    const later = "2026-10-06T06:00:00.000Z"
    db.insert(calendarEvents)
      .values([
        classRow({ uid: "only-1" }),
        classRow({ uid: "shared-1", title: "Physique", start: later }),
        classRow({
          uid: "shared-2",
          title: "Physique",
          start: later,
          calendarId: "cal-2",
        }),
        classRow({ uid: "only-2", title: "Chimie", calendarId: "cal-2" }),
      ])
      .run()
    insertOldTask("a", "only-1")
    insertOldTask("done", "only-1", 2)
    insertOldTask("shared", "shared-1")
    insertOldTask("other", "only-2")
    insertOldTask("event", "pers-1")
    insertOldTask("gone", "nowhere")
    db.update(checklistItems)
      .set({ isChecked: true })
      .where(eq(checklistItems.uuid, "done"))
      .run()
  }

  it("counts the tasks that the removal leaves without a class", async () => {
    seed()
    saveTaskOwnersAtStart()
    expect(lost()).toEqual(["gone"])
    expect(countTasksOnlyOn("cal-1")).toBe(2)
    expect(countTasksOnlyOn("cal-2")).toBe(1)
    await removeCalendar("cal-1")
    // "shared" is on the same class of the other calendar now.
    expect(lost().sort()).toEqual(["a", "done", "gone"])
  })

  it("does not warn about a task without a copy if another source has the class", async () => {
    insertCalendars("cal-1", "cal-2")
    await commitSync(
      ["cal-1", "cal-2"].map((calendarId) =>
        classRow({ uid: "shared", calendarId }),
      ),
    )
    insertOldTask("t", "shared")
    expect(countTasksOnlyOn("cal-1")).toBe(0)
    expect(countTasksOnlyOn("cal-2")).toBe(0)
  })

  it("counts a task that has no copy of its class yet", () => {
    insertCalendars("cal-1")
    db.insert(calendarEvents)
      .values([classRow({ uid: "only-1" })])
      .run()
    insertOldTask("a", "only-1")
    expect(readTasks().tasks[0]?.place).toBe("id")
    expect(countTasksOnlyOn("cal-1")).toBe(1)
    expect(countTasksOnlyOn("cal-2")).toBe(0)
  })

  it("answers none, and reports it, when the tasks cannot be read", () => {
    seed()
    const error = new Error("locked")
    jest.spyOn(timetable, "readTimetable").mockImplementationOnce(() => {
      throw error
    })
    expect(countTasksOnlyOn("cal-1")).toBe(0)
    expect(recordUnknownError).toHaveBeenCalledWith(
      error,
      "event-checklists/count-on-calendar",
    )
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
      if (/^select [^;]* from "calendar_events" order by/iu.test(source))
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
