/** @jest-environment ./jest/node-environment.js */

import { db } from "@/db"
import { commitSync } from "@/features/calendar/data/sync/repository"
import {
  clearAppDatabase,
  migrateAppDatabase,
} from "@/test-support/app-database"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"
import {
  classRow,
  insertCalendars,
  insertPersonalEvent,
} from "@/test-support/task-database"

import { saveTaskOwnersAtStart } from "./class-copies"
import { importTasks } from "./import"
import { readTasks } from "./tasks"

// A phone full of tasks takes this version over the old app. Its tasks arrive before the
// classes that they are on.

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

function countPlaces(): Record<string, number> {
  const counts: Record<string, number> = {}
  for (const { place } of readTasks().tasks)
    counts[place] = (counts[place] ?? 0) + 1
  return counts
}

async function startUpdatedApp(): Promise<void> {
  await migrateAppDatabase()
  saveTaskOwnersAtStart()
}

const uuidsOf = (event: string) =>
  readTasks()
    .byEvent.get(event)
    ?.map(({ item }) => item.uuid)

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
