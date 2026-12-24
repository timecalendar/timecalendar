/** @jest-environment ./jest/node-environment.js */

import { act, renderHook } from "@testing-library/react-native"

import { calendarEvents, db } from "@/db"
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
  screensToFollow,
} from "@/test-support/task-database"

import { readChecklistProgress, useChecklistProgress } from "./progress"
import { addTask, removeTask, setTaskDone } from "./repository"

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
  insertCalendars("cal-1")
  insertPersonalEvent("pers-1")
  db.insert(calendarEvents)
    .values([
      classRow({ uid: "C-1" }),
      classRow({ uid: "C-2", title: "Réseaux CM" }),
    ])
    .run()
})

describe("readChecklistProgress", () => {
  it("counts the tasks of the events asked for, and gives none without a task", async () => {
    insertOldTask("a", " C-1 ")
    insertOldTask("b", "C-1", 2)
    insertOldTask("c", "pers-1")
    insertOldTask("d", "C-2")
    setTaskDone("a", true)
    setTaskDone("c", true)
    expect([
      ...(await readChecklistProgress([" C-1 ", "C-1", "pers-1", "C-3", ""])),
    ]).toEqual([
      ["C-1", { completed: 1, total: 2, isComplete: false }],
      ["pers-1", { completed: 1, total: 1, isComplete: true }],
    ])
  })

  it("answers for more events than one statement can name", async () => {
    insertOldTask("a", "C-1")
    const uids = Array.from({ length: 5000 }, (_, index) => `x-${index}`)
    expect((await readChecklistProgress([...uids, "C-1"])).size).toBe(1)
    expect((await readChecklistProgress([])).size).toBe(0)
  })
})

describe("useChecklistProgress", () => {
  it("follows every edit, and keeps the same map while nothing changed", async () => {
    const { result, rerender } = await renderHook(() =>
      useChecklistProgress(["C-1"]),
    )
    expect(result.current.size).toBe(0)

    let uuid = ""
    await act(async () => {
      uuid = addTask("C-1", "Lire")
      addTask("C-2", "Autre cours")
      await screensToFollow()
    })
    expect(result.current.get("C-1")).toMatchObject({ completed: 0, total: 1 })
    const map = result.current
    await rerender({})
    expect(result.current).toBe(map)

    await act(async () => {
      setTaskDone(uuid, true)
      await screensToFollow()
    })
    expect(result.current.get("C-1")?.isComplete).toBe(true)
    await act(async () => {
      removeTask(uuid)
      await screensToFollow()
    })
    expect(result.current.size).toBe(0)
  })
})
