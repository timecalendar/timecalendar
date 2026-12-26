/** @jest-environment ./jest/node-environment.js */

import type { SeenDate } from "@timecalendar/client-core/events"
import { playRounds } from "@timecalendar/client-core/test/seenDateRounds"

import { addTask } from "@/features/event-checklists/data"
import {
  clearAppDatabase,
  migrateAppDatabase,
} from "@/test-support/app-database"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"
import { readContent, storeContent } from "@/test-support/series-content"
import { ZONE } from "@/test-support/series-requests"

import { dateStillShown, ofSeenDate, toDateOnScreen, toSeenDate } from "./dates"
import { selectPersonalEventRow, withMarks } from "./repository"
import { EventChangedError } from "./series-edits"
import { rowToEvent } from "./types"

// A date is open, and random edits of its series arrive. The details that follow it, and a
// task typed on it, each find that date again in the real database, or nothing.

jest.mock("expo-crypto", () => ({ randomUUID: () => crypto.randomUUID() }))
jest.mock("expo-sqlite", () =>
  jest.requireActual<object>("@/test-support/node-expo-sqlite"),
)
jest.unmock("drizzle-orm/expo-sqlite")
jest.unmock("drizzle-orm/expo-sqlite/migrator")

const ROUNDS = Number(process.env.RANDOM_ROUNDS ?? 100)
const TEXT = "Shoes"

let database: NodeExpoDatabase
beforeAll(async () => {
  database = await migrateAppDatabase()
})

/** Where the details are. */
function follow(seen: SeenDate) {
  const last = ofSeenDate(seen)
  const stored = withMarks(selectPersonalEventRow(last.uid).all())
  const row = dateStillShown(stored, last)
  if (!row) return null
  const event = rowToEvent(row)
  const { uid, startsAt } = event
  return { event: uid, startsAt, seen: toSeenDate(toDateOnScreen(event)) }
}

/** When the event that got the task starts. Null when it is refused. */
function placeOfTask(seen: SeenDate): Date | null {
  try {
    addTask({ ...ofSeenDate(seen), zone: ZONE }, TEXT)
  } catch (error) {
    if (error instanceof EventChangedError) return null
    throw error
  }
  const { events, tasks } = readContent()
  const task = tasks.find(({ text }) => text === TEXT)!
  const owner = events.find(
    ({ id }) =>
      "personalEvent" in task.owner && id === task.owner.personalEvent,
  )
  return owner!.time.startsAt
}

it("is the date with its name, for the details and for a task, after random edits", async () => {
  const { faults, count } = await playRounds(ROUNDS, (content, seen) => {
    clearAppDatabase(database)
    storeContent(content)
    const found = follow(seen)
    expect(placeOfTask(seen)).toEqual(found?.startsAt ?? null)
    return found
  })
  expect(faults.slice(0, 3)).toEqual([])
  const { found, gone, decoys } = count
  expect(Math.min(found, gone, decoys)).toBeGreaterThan(ROUNDS / 2)
}, 60_000)
