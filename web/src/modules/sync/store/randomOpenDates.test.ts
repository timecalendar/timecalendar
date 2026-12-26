import type { SeenDate, SeriesContent } from "@timecalendar/client-core/events"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import {
  lineOf,
  OPEN_DATE_CASES,
  playCase,
} from "../../../../../client-core/test/openDateCases"
import {
  type Found,
  playRounds,
} from "../../../../../client-core/test/seenDateRounds"
import {
  dateStillShown,
  type StoredEvents,
} from "../../calendar/business/eventDates"
import { seenDateOf } from "../../calendar/business/personalEvents"
import { EventChangedError } from "../../calendar/store/storeErrors"
import { addTask } from "../../calendar/store/taskEdits"
import { createMemoryBackend } from "../../calendar/store/workspaceBackend"
import { writeWorkspace } from "../../calendar/store/workspaceWriter"
import { readTimetableOf } from "../../calendar/testing/weeklySeries"
import { makeEventData } from "../../calendar/testing/workspace"
import { readRows, storeContent } from "../testing/seriesContent"
import type { Write } from "../testing/seriesElsewhere"

// A date is open, and edits of its series arrive. The details that follow it, and a task
// that was typed on it, each find that date again in the real store, or nothing.

const env = import.meta.env as Record<string, string | undefined>
const ROUNDS = Number(env.VITE_RANDOM_ROUNDS ?? 150)
const FIRST = Number(env.VITE_RANDOM_FIRST ?? 1)
const TEXT = "Shoes"

beforeAll(() => void vi.stubEnv("TZ", "Europe/Paris"))
afterAll(() => vi.unstubAllEnvs())

async function openStore(content: SeriesContent) {
  const backend = createMemoryBackend()
  const write: Write = (work) => writeWorkspace(backend, work)
  await write(storeContent(content))
  return write
}

const readStored = async (write: Write): Promise<StoredEvents> => {
  const { value } = await write(async (tx) => ({
    rows: await tx.all("personalEvents"),
    marks: await tx.all("dateMarks"),
  }))
  return value
}

/** Where the details are. */
function follow(stored: StoredEvents, seen: SeenDate, isAway: boolean) {
  const shown = dateStillShown(readTimetableOf(stored).events, seen, isAway)
  const event = shown?.personalId
  if (!event) return null
  const { title, start } = shown
  const startsAt = new Date(start)
  return { event, title, startsAt, seen: seenDateOf(event, shown) }
}

/** The event that holds a text left there once it is saved. Null when it is refused. */
async function placeOfTask(
  write: Write,
  seen: SeenDate,
): Promise<Found["saved"]> {
  const start = seen.shownAt.toISOString()
  const target = {
    ...makeEventData({ start, end: start }),
    personalId: seen.event,
  }
  try {
    await write(addTask(target, TEXT, undefined, seen))
  } catch (error) {
    if (error instanceof EventChangedError) return null
    throw error
  }
  const { value: after } = await write(readRows)
  const task = after.tasks.find(({ text }) => text === TEXT)!
  const event = after.events.find(
    ({ id }) =>
      "personalEvent" in task.owner && id === task.owner.personalEvent,
  )!
  return { event: event.id, title: event.title, startsAt: event.time.startsAt }
}

describe.each(OPEN_DATE_CASES)("an open date: $name", (one) => {
  it.each(["inOne", "apart", "quickly"] as const)("%s", async (how) => {
    const shown = await playCase(one, how, async (content, seen, isAway) => {
      const write = await openStore(content)
      const found = follow(await readStored(write), seen, isAway)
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

describe("an open date, after random edits", { timeout: 60_000 }, () => {
  // The series have a clock of their own, and the computer can have another one.
  it.each(["Europe/Paris", "UTC", "Pacific/Auckland"])(
    "is what the student saw, for the details and for a task, in %s",
    async (zone) => {
      vi.stubEnv("TZ", zone)
      const { faults, count } = await playRounds(
        { first: FIRST, rounds: ROUNDS, zone },
        async (content, seen, isAway) => {
          const write = await openStore(content)
          const found = follow(await readStored(write), seen, isAway)
          return found && { ...found, saved: await placeOfTask(write, seen) }
        },
      )
      expect(faults.slice(0, 3)).toEqual([])
      const { found, gone, decoys } = count
      expect(Math.min(found, gone, decoys)).toBeGreaterThan(ROUNDS / 2)
    },
  )
})
