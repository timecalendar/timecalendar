/** @jest-environment ./jest/node-environment.js */
import { recordUnknownError } from "@/firebase"
import {
  clearAppDatabase,
  migrateAppDatabase,
} from "@/test-support/app-database"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"
import { insertCalendars } from "@/test-support/task-database"

import { watchArrivals } from "./arrivals"

jest.mock("expo-sqlite", () =>
  jest.requireActual<object>("@/test-support/node-expo-sqlite"),
)
jest.unmock("drizzle-orm/expo-sqlite")
jest.unmock("drizzle-orm/expo-sqlite/migrator")
jest.mock("@/firebase", () => ({ recordUnknownError: jest.fn() }))

const DONE = { status: "ok" } as never
let database: NodeExpoDatabase
beforeAll(async () => {
  database = await migrateAppDatabase()
})
beforeEach(() => {
  clearAppDatabase(database)
  jest.clearAllMocks()
  insertCalendars("cal-held")
})

it("asks the school once, however many calendars arrive", async () => {
  const refresh = jest.fn(() => Promise.resolve(DONE))
  const follow = watchArrivals(refresh)
  insertCalendars("cal-1", "cal-2", "cal-3")
  await expect(follow()).resolves.toBe(DONE)
  expect(refresh).toHaveBeenCalledTimes(1)
})

it("asks nothing when no calendar arrived, or when one left", async () => {
  const refresh = jest.fn(() => Promise.resolve(DONE))
  await expect(watchArrivals(refresh)()).resolves.toBeNull()
  const follow = watchArrivals(refresh)
  clearAppDatabase(database)
  await expect(follow()).resolves.toBeNull()
  expect(refresh).not.toHaveBeenCalled()
})

it("says that the classes are missing, instead of failing the sync", async () => {
  const follow = watchArrivals(() => Promise.reject(new Error("no school")))
  insertCalendars("cal-1")
  await expect(follow()).resolves.toMatchObject({ status: "failed" })
  expect(recordUnknownError).toHaveBeenCalledTimes(1)
})
