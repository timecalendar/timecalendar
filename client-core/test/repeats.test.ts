import { describe, expect, it } from "vitest"
import examples from "../examples/repeats.json"
import * as events from "../src/events"

/** The rule of the examples, every Thursday from 15 October 2026, but for some parts. */
const ruleOf = (parts: object, without?: string): object =>
  Object.fromEntries(
    Object.entries({ ...examples.rule, ...parts }).filter(
      ([part]) => part !== without,
    ),
  )

const understood = (rule: object): events.Repeat => {
  const repeat = events.readRepeat(rule, events.intlClock)
  if (!repeat) throw new Error("A rule that is not understood")
  return repeat
}

type Stored = Omit<events.DatedEvent, "id" | "time"> & {
  time: { startsAt: string; endsAt: string }
}

const stored: Record<string, Stored> = examples.events

const eventOf = (id: string): events.DatedEvent => {
  const event = stored[id]
  if (!event) throw new Error(`Unknown event ${id}`)
  const { startsAt, endsAt } = event.time
  return {
    ...event,
    id,
    time: { startsAt: new Date(startsAt), endsAt: new Date(endsAt) },
  }
}

const shown = ({
  event,
  day,
  startsAt,
  endsAt,
}: events.ShownDate<events.DatedEvent>) => ({
  event: event.id,
  day,
  startsAt: startsAt.toISOString(),
  endsAt: endsAt.toISOString(),
})

type Example = { events: string[]; marks: events.DateMark[] }

/** The content of an example, in both orders: a device keeps no order. */
const contentsOf = ({ events: ids, marks }: Example) => {
  const content = { events: ids.map(eventOf), marks }
  return [
    content,
    { events: content.events.toReversed(), marks: marks.toReversed() },
  ]
}

describe("the rule of an event that repeats", () => {
  it.each(examples.rules)("$name: $understood", (example) => {
    const rule = ruleOf(example.parts, example.without)
    expect(events.readRepeat(rule, events.intlClock)).toBe(
      example.understood ? rule : null,
    )
  })

  it.each([undefined, null, "week", 7, []])(
    "does not understand %j",
    (rule) => {
      expect(events.readRepeat(rule, events.intlClock)).toBeNull()
    },
  )

  it.each(examples.summaries)("says $name", ({ parts, summary }) => {
    expect(events.summaryOfRepeat(understood(ruleOf(parts)))).toEqual(summary)
  })

  it.each(examples.ends)("ends $name", ({ parts, times, start, until }) => {
    const repeat = understood(ruleOf(parts))
    expect(events.untilAfterTimes(repeat, times, start)).toBe(until)
  })
})

describe("the dates of the events", () => {
  it.each(examples.dates)("$name", ({ from, to, expected, ...example }) => {
    const range = { from: new Date(from), to: new Date(to) }
    for (const content of contentsOf(example))
      expect(
        events.datesBetween(content, range, events.intlClock).map(shown),
      ).toEqual(expected)
  })

  it.each(examples.next)("$name", ({ now, expected, ...example }) => {
    for (const content of contentsOf(example)) {
      const found = events.nextDate(content, new Date(now), events.intlClock)
      expect(
        Object.fromEntries([...found].map(([id, date]) => [id, shown(date)])),
      ).toEqual(expected)
    }
  })

  it("gives the event as it was given, with what it holds", () => {
    const event = { ...eventOf("basket"), title: "Basket" }
    const range = {
      from: new Date("2026-10-15T00:00:00.000Z"),
      to: new Date("2026-10-16T00:00:00.000Z"),
    }
    const [date] = events.datesBetween(
      { events: [event], marks: [] },
      range,
      events.intlClock,
    )
    expect(date?.event).toBe(event)
  })

  // A row of an app from before series has neither field.
  it("shows an event without `repeat` and `partOf`, and passes over a damaged one", () => {
    const { time } = eventOf("dentist")
    const damaged = { startsAt: new Date(Number.NaN), endsAt: time.endsAt }
    const content = {
      events: [
        { id: "old", time },
        { id: "damaged", time: damaged },
        { ...eventOf("basket"), id: "damagedSeries", time: damaged },
      ],
      marks: [],
    }
    const range = { from: new Date(0), to: new Date("2027-01-01") }
    expect(
      events.datesBetween(content, range, events.intlClock).map(shown),
    ).toEqual([
      {
        event: "old",
        day: null,
        startsAt: "2026-10-20T09:00:00.000Z",
        endsAt: "2026-10-20T10:00:00.000Z",
      },
    ])
  })
})
