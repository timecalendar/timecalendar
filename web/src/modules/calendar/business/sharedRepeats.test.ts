import {
  type DatedEvent,
  datesBetween,
  intlClock,
  nextDate,
  type ShownDate,
} from "@timecalendar/client-core/events"
import examples from "@timecalendar/client-core/examples/repeats.json"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

// The examples of the package, run again with the tools of the website. A series keeps the
// time of its own zone, so the zone of the browser changes nothing.

const eventsOf = (ids: readonly string[]): DatedEvent[] =>
  ids.map((id) => {
    const { time, ...event } =
      examples.events[id as keyof typeof examples.events]
    return {
      ...event,
      id,
      time: {
        startsAt: new Date(time.startsAt),
        endsAt: new Date(time.endsAt),
      },
    }
  })

const shown = ({ event, day, startsAt, endsAt }: ShownDate<DatedEvent>) => ({
  event: event.id,
  day,
  startsAt: startsAt.toISOString(),
  endsAt: endsAt.toISOString(),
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
    const content = { events: eventsOf(events), marks }
    const range = { from: new Date(from), to: new Date(to) }
    expect(datesBetween(content, range, intlClock).map(shown)).toEqual(expected)
  })

  it.each(examples.next)(
    "$name",
    ({ events, marks, now, toCome, expected }) => {
      const content = { events: eventsOf(events), marks }
      const at = new Date(now)
      const found = nextDate(content, at, intlClock, undefined, { toCome })
      expect(
        Object.fromEntries([...found].map(([id, date]) => [id, shown(date)])),
      ).toEqual(expected)
    },
  )
})
