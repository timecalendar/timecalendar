/** @jest-environment ./jest/node-environment.js */
import type { QueueRow } from "@timecalendar/client-core/sync"

import { writeSyncOperations } from "@/db"
import {
  clearAppDatabase,
  migrateAppDatabase,
} from "@/test-support/app-database"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"

import { hasUnsentEdit, onUnsentEdit } from "./unsent"

jest.mock("expo-sqlite", () =>
  jest.requireActual<object>("@/test-support/node-expo-sqlite"),
)
jest.unmock("drizzle-orm/expo-sqlite")
jest.unmock("drizzle-orm/expo-sqlite/migrator")

const row = (id: string, change: Partial<QueueRow> = {}): QueueRow => ({
  id,
  action: "set",
  kind: "subject",
  record: "algo",
  fields: ["note"],
  at: "2026-12-24T09:00:00.000Z",
  seen: 1,
  replaces: [],
  accepted: null,
  refused: [],
  ...change,
})
const queue = (...rows: QueueRow[]) =>
  writeSyncOperations(rows.map((one) => ({ do: "queue", row: one })))
const nextTurn = () => new Promise((resolve) => setTimeout(resolve, 5))

let database: NodeExpoDatabase
beforeAll(async () => {
  database = await migrateAppDatabase()
})
beforeEach(() => clearAppDatabase(database))

it("knows an edit that waits from one that is accepted or refused", () => {
  expect(hasUnsentEdit()).toBe(false)
  queue(row("change-1", { accepted: 9 }))
  queue(row("change-2", { refused: [{ reason: "tooLong" }] as never }))
  expect(hasUnsentEdit()).toBe(false)
  queue(row("change-3"))
  expect(hasUnsentEdit()).toBe(true)
})

it("tells a burst of edits once, and never what the engine writes", async () => {
  const listener = jest.fn()
  const stop = onUnsentEdit(listener)
  queue(row("change-1"), row("change-2"), row("change-3"))
  await nextTurn()
  expect(listener).toHaveBeenCalledTimes(1)

  // The account has accepted everything.
  queue(
    row("change-1", { accepted: 9 }),
    row("change-2", { accepted: 9 }),
    row("change-3", { accepted: 9 }),
  )
  await nextTurn()
  expect(listener).toHaveBeenCalledTimes(1)

  stop()
  queue(row("change-4"))
  await nextTurn()
  expect(listener).toHaveBeenCalledTimes(1)
})
