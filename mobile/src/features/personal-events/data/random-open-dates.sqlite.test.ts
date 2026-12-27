/** @jest-environment ./jest/node-environment.js */

import type { SeenDate } from "@timecalendar/client-core/events"
import {
  lineOf,
  OPEN_DATE_CASES,
  playCase,
} from "@timecalendar/client-core/test/openDateCases"
import {
  type Found,
  playRounds,
} from "@timecalendar/client-core/test/seenDateRounds"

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

// A date is open, and edits of its series arrive. The details that follow it, and a task
// typed on it, each find that date again in the real database, or nothing.

jest.mock("expo-crypto", () => ({ randomUUID: () => crypto.randomUUID() }))
jest.mock("expo-sqlite", () =>
  jest.requireActual<object>("@/test-support/node-expo-sqlite"),
)
jest.unmock("drizzle-orm/expo-sqlite")
jest.unmock("drizzle-orm/expo-sqlite/migrator")

const ROUNDS = Number(process.env.RANDOM_ROUNDS ?? 100)
const FIRST = Number(process.env.RANDOM_FIRST ?? 1)
const TEXT = "Shoes"

let database: NodeExpoDatabase
beforeAll(async () => {
  database = await migrateAppDatabase()
})

/** Where the details are. */
function follow(seen: SeenDate, isAway: boolean, zone = ZONE) {
  const last = ofSeenDate(seen)
  const stored = withMarks(selectPersonalEventRow(last.uid).all())
  const row = dateStillShown(stored, last, zone, isAway)
  if (!row) return null
  const event = rowToEvent(row)
  const { uid, title, startsAt } = event
  const now = toSeenDate(toDateOnScreen(event))
  return { event: uid, title, startsAt, seen: now }
}

/** When the event that got the task starts. Null when it is refused. */
function placeOfTask(seen: SeenDate, zone: string): Found["saved"] {
  try {
    addTask({ ...ofSeenDate(seen), zone }, TEXT)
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
  const { id, title, time } = owner!
  return { event: id, title, startsAt: time.startsAt }
}

describe.each(OPEN_DATE_CASES)("an open date: $name", (one) => {
  it.each(["inOne", "apart", "quickly"] as const)("%s", async (how) => {
    const shown = await playCase(one, how, (content, seen, isAway) => {
      clearAppDatabase(database)
      storeContent(content)
      const found = follow(seen, isAway)
      return (
        found && {
          line: lineOf(found.title, found.startsAt),
          seen: found.seen,
        }
      )
    })
    expect(shown).toBe(one.shown[how])
  })
})

// The series have a clock of their own, and the student can choose another one.
it.each([ZONE, "UTC", "Pacific/Auckland"])(
  "is what the student saw, for the details and for a task, after random edits in %s",
  async (zone) => {
    const { faults, count } = await playRounds(
      { first: FIRST, rounds: ROUNDS, zone },
      (content, seen, isAway) => {
        clearAppDatabase(database)
        storeContent(content)
        const found = follow(seen, isAway, zone)
        return found && { ...found, saved: placeOfTask(seen, zone) }
      },
    )
    expect(faults.slice(0, 3)).toEqual([])
    const { found, gone, decoys } = count
    expect(Math.min(found, gone, decoys)).toBeGreaterThan(ROUNDS / 2)
  },
  60_000,
)
