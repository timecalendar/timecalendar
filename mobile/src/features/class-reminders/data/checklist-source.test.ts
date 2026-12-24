/** @jest-environment ./jest/node-environment.js */

import { act, renderHook } from "@testing-library/react-native"

import { calendarEvents, db } from "@/db"
import { commitSync } from "@/features/calendar/data/sync/repository"
import { setTaskDone } from "@/features/event-checklists/data"
import { migrateAppDatabase } from "@/test-support/app-database"
import {
  classRow,
  insertCalendars,
  insertOldTask,
  screensToFollow,
} from "@/test-support/task-database"

import { useUncheckedChecklistItems } from "./sources"

jest.mock("expo-sqlite", () =>
  jest.requireActual<object>("@/test-support/node-expo-sqlite"),
)
jest.unmock("drizzle-orm/expo-sqlite")
jest.unmock("drizzle-orm/expo-sqlite/migrator")

it("gives the open tasks of each class in display order, also after the school recreated it", async () => {
  await migrateAppDatabase()
  insertCalendars("cal-1")
  db.insert(calendarEvents)
    .values([
      classRow({ uid: "C-1" }),
      classRow({ uid: "C-2", title: "Réseaux CM" }),
    ])
    .run()
  insertOldTask("b", "C-1", 3)
  insertOldTask("a", "C-1  ", 1)
  insertOldTask("c", "C-1", 2)
  insertOldTask("d", "C-1", 4)
  insertOldTask("e", "C-2")
  setTaskDone("d", true)
  setTaskDone("e", true)

  const { result } = await renderHook(() => useUncheckedChecklistItems())
  const contents = () =>
    [...result.current.byEventUid].map(([uid, items]) => [
      uid,
      items.map(({ content }) => content),
    ])
  expect(result.current.ready).toBe(true)
  expect(contents()).toEqual([["C-1", ["Task a", "Task c", "Task b"]]])

  await act(async () => {
    await commitSync([classRow({ uid: "NEW" })])
    await screensToFollow()
  })
  expect(contents()).toEqual([["NEW", ["Task a", "Task c", "Task b"]]])
})
