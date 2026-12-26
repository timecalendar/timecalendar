import { expect, it } from "vitest"
import {
  type DateOf,
  markReader,
  type SeriesContent,
  type SeriesEvent,
} from "../src/events"
import { BASKETS } from "./basketDates"
import { clock } from "./seriesEdits"

// What a mark says to a student: which event, on which day of their screen, and whether
// the date was removed or changed.

const [BASKET] = BASKETS.events as [SeriesEvent]
const RULE = BASKET.repeat!
const DAY = "2026-10-29"
const DATE: DateOf = { event: BASKET.id, day: DAY }

const at = (day: string, from: string, to: string) => ({
  startsAt: new Date(`${day}T${from}:00Z`),
  endsAt: new Date(`${day}T${to}:00Z`),
})
/** The event that the student made of this date, on another day. */
const MATCH: SeriesEvent = {
  ...BASKET,
  id: "match",
  title: "Match",
  time: at("2026-10-31", "14:00", "16:00"),
  repeat: null,
  partOf: DATE,
}
/** The series from this date on, under another title. */
const LATER: SeriesEvent = {
  ...BASKET,
  id: "later",
  title: "Handball",
  time: at("2026-10-22", "16:30", "18:00"),
  repeat: { ...RULE, from: "2026-10-22" },
  partOf: { event: BASKET.id, day: "2026-10-22" },
}
/** Each Friday since the student moved the series, whose dates keep their names. */
const MOVED: SeriesEvent = {
  ...BASKET,
  time: at("2026-10-16", "16:30", "18:00"),
  repeat: { ...RULE, from: "2026-10-16", shift: 1 },
}
/** The date after it. */
const AFTER: DateOf = { event: BASKET.id, day: "2026-11-05" }
const UNKNOWN: SeriesEvent = {
  ...BASKET,
  repeat: { pattern: "ofALaterVersion" },
}

const read = (events: readonly SeriesEvent[], date = DATE) => {
  const content: SeriesContent = {
    events,
    marks: [{ date, hidden: true }],
    tasks: [],
  }
  const marked = markReader(content, clock)(date)
  return [
    marked.event?.title ?? null,
    marked.date?.startsAt.toISOString() ?? null,
    marked.date?.endsAt.toISOString() ?? null,
    marked.isReplaced ? "changed" : "removed",
  ]
}

// Paris left summer time on 25 October.
const HOURS = ["2026-10-29T17:30:00.000Z", "2026-10-29T19:00:00.000Z"]
const MOVED_HOURS = ["2026-10-30T17:30:00.000Z", "2026-10-30T19:00:00.000Z"]

it.each<[string, SeriesEvent[], (string | null)[]]>([
  ["a removed date", [BASKET], ["Basket", ...HOURS, "removed"]],
  ["a changed one", [BASKET, MATCH], ["Basket", ...HOURS, "changed"]],
  [
    "one of a series that was moved, on the day that the student saw",
    [MOVED],
    ["Basket", ...MOVED_HOURS, "removed"],
  ],
  ["one of a later part", [BASKET, LATER], ["Handball", ...HOURS, "removed"]],
  [
    "one of a rule that this version cannot read",
    [UNKNOWN],
    [null, null, null, "removed"],
  ],
  [
    "a changed one of such a rule",
    [MATCH, UNKNOWN],
    [null, null, null, "changed"],
  ],
  [
    "one of a later part that this version cannot read",
    [BASKET, { ...LATER, repeat: UNKNOWN.repeat }],
    [null, null, null, "removed"],
  ],
  [
    "one of an earlier part, when a later one cannot be read",
    [BASKET, { ...LATER, repeat: UNKNOWN.repeat, partOf: AFTER }],
    ["Basket", ...HOURS, "removed"],
  ],
  [
    "one of a first part that is gone, beside a later one",
    [{ ...LATER, time: at(AFTER.day, "17:30", "19:00"), partOf: AFTER }],
    [null, null, null, "removed"],
  ],
  [
    "one that no part gives any more",
    [{ ...LATER, repeat: { ...RULE, until: "2026-10-22" } }],
    [null, null, null, "removed"],
  ],
  [
    "one of a later part that is gone, beside the part that ended before it",
    [{ ...BASKET, repeat: { ...RULE, until: "2026-10-28" } }],
    [null, null, null, "removed"],
  ],
  [
    "one of a moved series that ended the day before, on screen",
    [{ ...MOVED, repeat: { ...MOVED.repeat!, until: "2026-10-29" } }],
    [null, null, null, "removed"],
  ],
  [
    "one of a moved series that ends that day, on screen",
    [{ ...MOVED, repeat: { ...MOVED.repeat!, until: "2026-10-30" } }],
    ["Basket", ...MOVED_HOURS, "removed"],
  ],
  [
    "a changed one whose series is gone",
    [MATCH],
    [null, null, null, "changed"],
  ],
  [
    "a removed one whose series is gone",
    [{ ...MATCH, partOf: { ...DATE, day: "2026-11-05" } }],
    [null, null, null, "removed"],
  ],
])("reads %s", (_, events, expected) => {
  expect(read(events)).toEqual(expected)
})

it("says no day for a name that is not one of the series", () => {
  expect(read([BASKET], { ...DATE, day: "2026-10-28" })).toEqual([
    "Basket",
    null,
    null,
    "removed",
  ])
})

it("opens the series once for all their marks", () => {
  let opened = 0
  const events = Array.from({ length: 50 }, (_, rank) => ({
    ...BASKET,
    id: `basket ${rank}`,
    // Read once each time that the series are opened.
    get partOf() {
      opened += 1
      return null
    },
  }))
  const reader = markReader({ events, marks: [] }, clock)
  const before = opened
  for (const { id } of events)
    expect(reader({ event: id, day: DAY })).toMatchObject({
      event: { id },
      isReplaced: false,
    })
  expect(opened).toBe(before)
})
