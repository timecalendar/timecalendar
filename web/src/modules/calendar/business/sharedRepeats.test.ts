import examples from "@timecalendar/client-core/examples/repeats.json"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { PersonalEventRow } from "../store/workspaceRows"
import type { WorkspaceEvent } from "../types"
import {
  datesInRange,
  nextDates,
  splitEvents,
  type StoredEvents,
} from "./eventDates"

// The examples of the package, given to the website as the rows of its browser, and read
// as its screens read them. A series keeps the time of its own zone, so the zone of the
// browser changes nothing.

const eventOf = (id: string) =>
  examples.events[id as keyof typeof examples.events]

const rowOf = (id: string) => {
  const { time, repeat, partOf } = eventOf(id)
  const row: object = {
    id,
    title: id,
    color: "#E91E63",
    time: { start: time.startsAt, end: time.endsAt },
    repeat,
    partOf,
  }
  return row as PersonalEventRow
}

const read = (ids: readonly string[], marks: readonly object[]) => {
  const rows = ids.map(rowOf)
  const stored = { rows, marks: marks as StoredEvents["marks"] }
  return { ...splitEvents(stored, ""), tasksOf: () => [] }
}

type Shown = { event?: string; day: string | null }
const shown = ({ personalId, day, start, end }: WorkspaceEvent) => ({
  event: personalId,
  day: day ?? null,
  startsAt: start,
  endsAt: end,
})

afterEach(() => void vi.unstubAllEnvs())

describe.each([
  ["Paris", "Europe/Paris", 14],
  ["Montréal", "America/Montreal", 8],
])("the dates of a series, for a browser in %s", (_city, zone, hours) => {
  beforeEach(() => void vi.stubEnv("TZ", zone))

  it("are read with the clock of that city", () => {
    expect(new Date("2026-10-15T12:00:00Z").getHours()).toBe(hours)
  })

  it.each(examples.dates)("$name", ({ events, marks, from, to, expected }) => {
    const range = { start: new Date(from), end: new Date(to) }
    expect(datesInRange(read(events, marks), range).map(shown)).toEqual(
      expected,
    )
  })

  it.each(examples.next)(
    "$name",
    ({ events, marks, now, toCome = false, expected }) => {
      const dates = nextDates(read(events, marks), new Date(now), { toCome })
      // A list has a line for each series. A date that the student changed counts there
      // for its series.
      const all: object = expected
      const lines = Object.entries(all as Record<string, Shown>)
        .filter(([id, { day }]) => eventOf(id).repeat || day === null)
        .map(([, date]) => date)
      expect(new Set(dates.map(shown))).toEqual(new Set(lines))
    },
  )
})
