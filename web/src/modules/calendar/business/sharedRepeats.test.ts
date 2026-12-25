import {
  type DatedEvent,
  datesBetween,
  intlClock,
  nextDate,
  type ShownDate,
} from "@timecalendar/client-core/events"
import examples from "@timecalendar/client-core/examples/repeats.json"
import { describe, expect, it } from "vitest"

// The examples of the package, run again with the tools and the time zones of the
// website. No screen shows a series yet.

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

describe("the website gives the dates of a series as the shared rules do", () => {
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
