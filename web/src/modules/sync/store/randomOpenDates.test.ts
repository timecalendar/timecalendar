import type { SeenDate, SeriesContent } from "@timecalendar/client-core/events"
import { describe, expect, it } from "vitest"
import { playRounds } from "../../../../../client-core/test/seenDateRounds"
import {
  dateStillShown,
  type StoredEvents,
} from "../../calendar/business/eventDates"
import { seenDateOf } from "../../calendar/business/personalEvents"
import type { TaskTarget } from "../../calendar/business/tasks"
import { EventChangedError } from "../../calendar/store/storeErrors"
import { addTask } from "../../calendar/store/taskEdits"
import { createMemoryBackend } from "../../calendar/store/workspaceBackend"
import { writeWorkspace } from "../../calendar/store/workspaceWriter"
import { readTimetableOf } from "../../calendar/testing/weeklySeries"
import { makeEventData } from "../../calendar/testing/workspace"
import { readRows, storeContent } from "../testing/seriesContent"
import type { Write } from "../testing/seriesElsewhere"

// A date is open, and random edits of its series arrive. The details that follow it, and
// a task typed on it, each find that date again in the real store, or nothing.

const env = import.meta.env as Record<string, string | undefined>
const ROUNDS = Number(env.VITE_RANDOM_ROUNDS ?? 150)
const TEXT = "Shoes"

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
function follow(stored: StoredEvents, seen: SeenDate) {
  const shown = dateStillShown(readTimetableOf(stored).events, seen)
  const event = shown?.personalId
  if (!event) return null
  const startsAt = new Date(shown.start)
  return { event, startsAt, seen: seenDateOf(event, shown) }
}

/** When the event that got the task starts. Null when it is refused. */
async function placeOfTask(
  write: Write,
  { open, family, shownAt }: SeenDate,
): Promise<Date | null> {
  const start = shownAt.toISOString()
  const target: TaskTarget & { personalId: string } = {
    ...makeEventData({ start, end: start }),
    personalId: open.event,
    ...(open.day && {
      day: open.day,
      dateOf: { event: family, day: open.day },
    }),
  }
  try {
    await write(addTask(target, TEXT))
  } catch (error) {
    if (error instanceof EventChangedError) return null
    throw error
  }
  const { value: after } = await write(readRows)
  const task = after.tasks.find(({ text }) => text === TEXT)!
  const event = after.events.find(
    ({ id }) =>
      "personalEvent" in task.owner && id === task.owner.personalEvent,
  )
  return event!.time.startsAt
}

describe("an open date, after random edits", { timeout: 60_000 }, () => {
  it("is the one with its name, for the details and for a task", async () => {
    const { faults, count } = await playRounds(
      ROUNDS,
      async (content, seen) => {
        const write = await openStore(content)
        const found = follow(await readStored(write), seen)
        expect(await placeOfTask(write, seen)).toEqual(found?.startsAt ?? null)
        return found
      },
    )
    expect(faults.slice(0, 3)).toEqual([])
    const { found, gone, decoys } = count
    expect(Math.min(found, gone, decoys)).toBeGreaterThan(ROUNDS / 2)
  })
})
