/** @jest-environment ./jest/node-environment.js */

import { act, renderHook, waitFor } from "@testing-library/react-native"
import { getDerivedId } from "@timecalendar/client-core/sync/engine"

import {
  clearAppDatabase,
  migrateAppDatabase,
} from "@/test-support/app-database"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"
import { saveEvents } from "@/test-support/task-database"
import { BASKET, ON_FRIDAY } from "@/test-support/weekly-series"

import { useMarkedDays } from "./hooks"

// The page that compares two devices reads what became of a date while it is open.

jest.mock("expo-crypto", () => ({ randomUUID: () => crypto.randomUUID() }))
jest.mock("expo-sqlite", () =>
  jest.requireActual<object>("@/test-support/node-expo-sqlite"),
)
jest.unmock("drizzle-orm/expo-sqlite")
jest.unmock("drizzle-orm/expo-sqlite/migrator")

let database: NodeExpoDatabase
beforeAll(async () => {
  database = await migrateAppDatabase()
})
beforeEach(() => clearAppDatabase(database))

const markId = (day: string) => getDerivedId("dateMark", BASKET.uid, day)

it("follows the changed dates of the database", async () => {
  const markOf = (day: string) => ({
    date: { event: BASKET.uid, day },
    hidden: true,
  })
  const marks = [markOf("2026-10-22"), markOf("2026-11-05")]
  saveEvents({ rows: [BASKET], marks })
  const { result } = await renderHook(() => useMarkedDays())
  const thursday = {
    name: "Basketball",
    isHidden: true,
    isReplaced: false,
    startsAt: new Date("2026-10-22T16:30:00.000Z"),
  }
  const removed = {
    name: "Basketball",
    isHidden: true,
    isReplaced: false,
    startsAt: new Date("2026-11-05T17:30:00.000Z"),
  }
  expect(result.current).toEqual(
    new Map([
      [markId("2026-10-22"), thursday],
      [markId("2026-11-05"), removed],
    ]),
  )
  // Friday, in place of the practice of the 22nd.
  await act(() => saveEvents({ rows: [BASKET, ON_FRIDAY], marks }))
  await waitFor(() =>
    expect(result.current).toEqual(
      new Map([
        [markId("2026-10-22"), { ...thursday, isReplaced: true }],
        [markId("2026-11-05"), removed],
      ]),
    ),
  )
})

it("shares one date_marks SQLite read across mounted consumers and resets after unmount", async () => {
  saveEvents({
    rows: [BASKET],
    marks: [{ date: { event: BASKET.uid, day: "2026-10-22" }, hidden: true }],
  })
  const reads: string[] = []
  database.onExecute = (sql) => {
    if (sql.includes('from "date_marks"')) reads.push(sql)
  }

  const first = await renderHook(() => ({
    a: useMarkedDays(),
    b: useMarkedDays(),
    c: useMarkedDays(),
  }))
  expect(reads).toHaveLength(1)
  expect(first.result.current.a.size).toBe(1)
  expect(first.result.current.b.size).toBe(1)
  expect(first.result.current.c.size).toBe(1)
  await first.unmount()

  clearAppDatabase(database)
  const second = await renderHook(() => useMarkedDays())
  expect(second.result.current.size).toBe(0)
  await second.unmount()
})
