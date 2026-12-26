/** @jest-environment ./jest/node-environment.js */

import {
  type AskedQuestion,
  dateFormValuesOf,
  findDate,
  type SeriesContent,
  type SeriesRequest,
} from "@timecalendar/client-core/events"
import {
  askedIn,
  calendarOf,
  clock,
  contentOf,
  detailsOf,
  editOf,
  type Example,
  EXAMPLES,
  textOf,
} from "@timecalendar/client-core/test/seriesEdits"
import {
  HOLDER,
  type Ids,
  KNOWN,
  linesOfQueue,
  named,
  rangeOf,
  type Sent,
  wantedQueue,
  withoutIds,
} from "@timecalendar/client-core/test/storedExamples"

import { db, syncQueue, syncStorage } from "@/db"
import {
  clearAppDatabase,
  dump,
  migrateAppDatabase,
} from "@/test-support/app-database"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"
import { readContent, storeContent } from "@/test-support/series-content"
import { signIn } from "@/test-support/sync-memory"

import { RepeatingEventError } from "./read-only"
import { askSeries, editSeries } from "./series-edits"

// Every example of an edit of a series, through the real database of the phone: what it
// saves, and what waits for the account, in which order.

jest.mock("expo-crypto", () => ({ randomUUID: () => crypto.randomUUID() }))
jest.mock("expo-sqlite", () =>
  jest.requireActual<object>("@/test-support/node-expo-sqlite"),
)
jest.unmock("drizzle-orm/expo-sqlite")
jest.unmock("drizzle-orm/expo-sqlite/migrator")

const ZONE = "Europe/Paris"

let database: NodeExpoDatabase
beforeAll(async () => {
  database = await migrateAppDatabase()
})
beforeEach(() => {
  clearAppDatabase(database)
})

/** The dates that show, whole, with their tasks. */
const shownBy = (content: SeriesContent, example: Example) =>
  calendarOf(content, rangeOf(example)).map(detailsOf).toSorted()

/** The account has it all: nothing waits any more. */
const settle = () => db.delete(syncQueue).run()

/** Changes the title of all of the series of one date, the same one on each calendar. */
function renameAll(example: Example): void {
  const [first] = calendarOf(readContent(), rangeOf(example))
    .filter(({ date }) => date.day !== null)
    .toSorted((a, b) => (detailsOf(a) < detailsOf(b) ? -1 : 1))
  if (!first) return
  const opened = dateFormValuesOf(first.date)
  const request: SeriesRequest = {
    open: { event: first.date.event.id, day: first.date.day },
    shownAt: opened.startsAt,
    edit: {
      do: "change",
      form: { opened, saved: { ...opened, title: "Other" } },
    },
  }
  const answered = askSeries(request, ZONE)
  if (answered.status !== "asked") return
  const { asked } = answered
  const { question } = asked
  const answer = question.ask === "choose" ? "all" : question.answer
  editSeries(request, asked, answer, ZONE)
}

/** Each step, then a sync. */
async function play(example: Example) {
  await signIn()
  storeContent(named(contentOf(example)))
  const results = []
  const chosen: Ids = new Map()
  for (const step of example.steps) {
    const before = readContent()
    const { open, edit } = named(
      { open: step.open, edit: editOf(step) },
      chosen,
    )
    const date = findDate(before, open, clock)
    // The date of one example is hidden: it showed at midnight, for all that it matters.
    const shownAt = date?.startsAt ?? new Date(`${open.day}T00:00:00+02:00`)
    const request: SeriesRequest = { open, shownAt, edit }
    const now = askSeries(request, ZONE)
    // The dates of now, with the question of the example, which can be too old.
    const asked: AskedQuestion = {
      ...(now.status === "asked"
        ? now.asked
        : { at: new Date(), date: shownAt, dates: {} }),
      question: askedIn(step),
    }
    const result = editSeries(request, asked, step.answer, ZONE)
    const queue = linesOfQueue((await syncStorage.read([])).queue)
    const after = readContent()
    results.push({ step, before, after, result, queue })
    settle()
    // The names that the examples give to the ids of the store.
    const shown = calendarOf(after, rangeOf(example))
    step.calendar?.forEach((line, rank) => {
      const name = HOLDER.exec(line)?.groups?.event
      const id = shown[rank]?.date.event.id
      if (name && id) chosen.set(name, id)
    })
  }
  return results
}

/** Those whose rule this version reads: it writes nothing on the others. */
const isRead = ([name]: (typeof KNOWN)[number]) => !name.includes("understood")
const READ = KNOWN.filter(isRead)

describe("an example, in the database of the phone", () => {
  it("is nearly every example", () => {
    expect([EXAMPLES.length, READ.length]).toEqual([176, 174])
  })

  it.each(READ)("shows the same calendar: %s", async (_, example) => {
    const results = await play(example)
    for (const { step, before, after, result, queue } of results) {
      // What waits for the account, record by record.
      expect(queue).toEqual(wantedQueue((step.writes ?? []) as Sent[]))
      if (!step.writes) {
        expect(result.status).not.toBe("saved")
        expect(after).toEqual(before)
        continue
      }
      expect(result.status).toBe("saved")
      // Two dates at the same time are in the order of their ids.
      expect(
        calendarOf(after, rangeOf(example)).map(textOf).toSorted(),
      ).toEqual(step.calendar?.map(withoutIds).toSorted())
    }
    // A later change of all reaches the dates that still follow their series.
    const { after } = results.at(-1)!
    renameAll(example)
    const renamed = shownBy(readContent(), example)
    clearAppDatabase(database)
    storeContent(after)
    renameAll(example)
    expect(renamed).toEqual(shownBy(readContent(), example))
  })

  it.each(
    EXAMPLES.filter(({ name }) => !READ.some(([read]) => read === name)).map(
      (example) => [example.name, example] as const,
    ),
  )("writes nothing: %s", (_, example) => {
    storeContent(named(contentOf(example)))
    const before = dump(database)
    for (const step of example.steps) {
      const request: SeriesRequest = {
        open: named(step.open),
        shownAt: new Date(),
        edit: editOf(step),
      }
      expect(() => askSeries(request, ZONE)).toThrow(RepeatingEventError)
    }
    expect(dump(database)).toEqual(before)
  })
})
