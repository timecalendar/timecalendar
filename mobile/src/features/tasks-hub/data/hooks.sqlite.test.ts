/** @jest-environment ./jest/node-environment.js */

import { act, renderHook } from "@testing-library/react-native"

import { calendarEvents, checklistItems, db, eq, userCalendars } from "@/db"
import { commitSync } from "@/features/calendar/data/sync/repository"
import {
  addTask,
  saveTaskOwnersAtStart,
  useChecklist,
} from "@/features/event-checklists/data"
import { remove, setString, STORAGE_KEYS } from "@/storage"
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
  screensToFollow,
} from "@/test-support/task-database"

import { useTasksHub } from "./hooks"

// No task may be out of reach. Each one is in the task list, or on the screen of a
// class or event that the student can open or show again. Nothing is mocked but the
// clock.

const mockNow = new Date("2026-12-14T09:00:00Z")
jest.mock("@/features/calendar/data", () => ({
  ...jest.requireActual<object>("@/features/calendar/data"),
  useCalendarClock: () => mockNow,
}))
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

let database: NodeExpoDatabase

beforeAll(async () => {
  database = await migrateAppDatabase()
})

beforeEach(() => {
  clearAppDatabase(database)
  remove(STORAGE_KEYS.hiddenEvents)
})

const START = "2026-12-15T08:00:00.000Z"
const END = "2026-12-15T10:00:00.000Z"
const classOf = (uid: string, calendarId = "cal-1") =>
  classRow({ uid, title: `Class ${uid}`, start: START, end: END, calendarId })

/** The task list, and the list of the class or event of each task. */
async function openScreens(eventUids: readonly string[]) {
  const hub = await renderHook(() => useTasksHub())
  const lists = new Map<string, () => string[]>()
  for (const uid of eventUids) {
    const { result } = await renderHook(() => useChecklist(uid))
    lists.set(uid, () => result.current.map(({ uuid }) => uuid))
  }
  return {
    inHub: () => {
      const { open, completed } = hub.result.current.groups
      return [...open.flatMap(({ tasks }) => tasks), ...completed]
        .map(({ item }) => item.uuid)
        .sort()
    },
    withoutClass: () =>
      hub.result.current.groups.withoutClass
        .map(({ item }) => item.uuid)
        .sort(),
    onScreenOf: (uid: string) => lists.get(uid)!(),
  }
}

const setOwner = (uuid: string, owner: string | null) =>
  void db
    .update(checklistItems)
    .set({ owner })
    .where(eq(checklistItems.uuid, uuid))
    .run()

it("reaches every task of the database, whatever its owner", async () => {
  insertCalendars("cal-1", "cal-off", "cal-gone")
  db.update(userCalendars)
    .set({ visible: false })
    .where(eq(userCalendars.id, "cal-off"))
    .run()
  insertPersonalEvent("pers-1")
  insertPersonalEvent(" pers-2 ")
  await commitSync([
    classOf("C-1"),
    classOf("hidden"),
    classOf("moved"),
    classOf("removed"),
    classOf("broken"),
    classOf("off", "cal-off"),
    classOf("old-calendar", "cal-gone"),
  ])
  setString(
    STORAGE_KEYS.hiddenEvents,
    JSON.stringify({ uidHiddenEvents: ["hidden"], namedHiddenEvents: [] }),
  )

  for (const uid of [
    "C-1",
    " C-1 ",
    "hidden",
    "moved",
    "removed",
    "broken",
    "off",
    "old-calendar",
    "pers-1",
    "pers-2",
    "pers-gone",
    "",
  ])
    insertOldTask(`on ${uid}`, uid)
  insertOldTask("blank on C-1", "C-1", 9, " ")
  insertOldTask("blank on removed", "removed", 9, "")
  saveTaskOwnersAtStart()
  insertOldTask("written by an older version", "C-1", 10)
  insertOldTask("id alone, class back", "C-1", 11)
  setOwner("id alone, class back", '{"classId":"C-1"}')
  insertOldTask("unreadable owner", "nowhere")
  setOwner("unreadable owner", "{")
  addTask("C-1", "new")
  addTask("pers-1", "new")

  // The school moves a class, drops another one and sends one that cannot be read. A
  // calendar leaves the list, while its rows are still there.
  await commitSync([
    classOf("C-1"),
    classOf("hidden"),
    {
      ...classOf("moved"),
      startsAt: "2026-12-16T08:00:00.000Z",
      endsAt: "2026-12-16T10:00:00.000Z",
    },
    { ...classOf("broken"), endsAt: "2026-12-01T10:00:00.000Z" },
    classOf("off", "cal-off"),
    classOf("old-calendar", "cal-gone"),
  ])
  db.delete(userCalendars).where(eq(userCalendars.id, "cal-gone")).run()

  const screens = await openScreens(["C-1", "hidden", "off", "pers-1"])
  const everyTask = [...readTaskRows().keys()]
  const reached = new Set([
    ...screens.inHub(),
    ...screens.withoutClass(),
    ...["C-1", "hidden", "off", "pers-1"].flatMap(screens.onScreenOf),
  ])
  expect(everyTask.filter((uuid) => !reached.has(uuid))).toEqual([])
  expect(everyTask).toHaveLength(19)

  // Hidden by the student: not in the list, back with the class.
  expect(screens.inHub()).not.toContain("on hidden")
  expect(screens.withoutClass()).not.toContain("on hidden")
  expect(screens.onScreenOf("hidden")).toEqual(["on hidden"])
  expect(screens.withoutClass()).toEqual(
    [
      "on ",
      "on removed",
      "blank on removed",
      "on broken",
      "on old-calendar",
      "on pers-gone",
      "id alone, class back",
      "unreadable owner",
    ].sort(),
  )
  // Nothing twice.
  expect(
    screens.inHub().filter((uuid) => screens.withoutClass().includes(uuid)),
  ).toEqual([])
})

it("follows a refresh while the task list is open", async () => {
  insertCalendars("cal-1")
  await commitSync([classOf("C-1"), classOf("C-2")])
  insertOldTask("a", "C-1")
  insertOldTask("b", "C-2")
  saveTaskOwnersAtStart()
  const screens = await openScreens([])
  expect(screens.inHub()).toEqual(["a", "b"])

  await act(async () => {
    await commitSync([{ ...classOf("C-1"), uid: "NEW" }])
    await screensToFollow()
  })
  expect(screens.inHub()).toEqual(["a"])
  expect(screens.withoutClass()).toEqual(["b"])

  await act(async () => {
    db.insert(calendarEvents).values(classOf("C-2")).run()
    await screensToFollow()
  })
  expect(screens.inHub()).toEqual(["a", "b"])
  expect(screens.withoutClass()).toEqual([])
})
