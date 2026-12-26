import { describe, expect, it } from "vitest"
import {
  findShown,
  type SeriesAnswer,
  type SeriesContent,
  type SeriesEvent,
  type SeriesRequest,
} from "../src/events"
import {
  BASKETS,
  changeOn,
  editElsewhere,
  mergeOf,
  requestOn,
  STUDENT,
} from "./basketDates"

// The date that was open, once the edits of other devices arrived in one go. The details,
// the forms, the tasks, the undo and the list of the quick add all ask `findShown`. A date
// that is gone by mistake costs one tap, and a task on another date costs more: it is
// that date or nothing.

type Shown = Pick<SeriesRequest, "open" | "shownAt">

const [BASKET] = BASKETS.events as [SeriesEvent]

/** The hours of a moment in Paris, as the student reads them. */
const inParis = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Europe/Paris",
  dateStyle: "short",
  timeStyle: "short",
})
const textOf = (event: SeriesEvent, startsAt: Date) =>
  `${inParis.format(startsAt)} ${event.title}`

/** An ordinary event that was open when it started at this moment. */
const once = (shownAt: string): Shown => ({
  open: { event: BASKET.id, day: null },
  shownAt: new Date(shownAt),
})
const datedOn = (content: SeriesContent, day: string): Shown => {
  const { open, shownAt } = requestOn(content, day)
  return { open, shownAt }
}

const contentWith = (values: Partial<SeriesEvent>): SeriesContent => ({
  ...BASKETS,
  events: [{ ...BASKET, ...values }],
})
const change = (
  content: SeriesContent,
  day: string,
  hours: number,
  answer: SeriesAnswer,
  title?: string,
) => editElsewhere(content, changeOn(content, day, hours, title), answer)
const remove = (
  content: SeriesContent,
  day: string,
  answer: SeriesAnswer = "this",
) => editElsewhere(content, requestOn(content, day), answer)
const giveTask = (content: SeriesContent, day: string) =>
  editElsewhere(content, requestOn(content, day, { do: "own" }), "this")

const WEEK = 7 * 24
const ALONE = contentWith({ repeat: null })

/** From 22 October on, on Fridays. Then the one of 6 November goes to 30 October, 10:00. */
const FRIDAYS = change(BASKETS, "2026-10-22", 24, "following", "Basket")
const ON_FRIDAY = change(FRIDAYS, "2026-11-06", -WEEK - 8.5, "this")

/** At 00:30 in Paris, every day in UTC: 25 October has 25 hours, and two dates in Paris. */
const DAILY = contentWith({
  time: {
    startsAt: new Date("2026-10-24T22:30:00Z"),
    endsAt: new Date("2026-10-24T22:45:00Z"),
  },
  repeat: { ...BASKET.repeat, from: "2026-10-24", unit: "day", zone: "UTC" },
})

/** On Sundays at 23:30, with the day that has 25 hours. */
const LATE = contentWith({
  time: {
    startsAt: new Date("2026-10-18T21:30:00Z"),
    endsAt: new Date("2026-10-18T21:45:00Z"),
  },
  repeat: { ...BASKET.repeat, from: "2026-10-18" },
})

const HANDBALL = change(BASKETS, "2026-10-22", 0, "following", "Handball")
const NO_FIRST_PART: SeriesContent = {
  ...HANDBALL,
  events: HANDBALL.events.filter(({ id }) => id !== BASKET.id),
}

/** Two devices cut the series there: Handball on Thursday, and Swimming on Wednesday. */
const TWO_CUTS = mergeOf(
  BASKETS,
  change(BASKETS, "2026-10-29", 0, "following", "Handball"),
  change(BASKETS, "2026-10-29", -24, "following", "Swimming"),
)

/** The one of 29 October is on the 22nd too, before the usual one. */
const TWO_ON_THURSDAY = change(BASKETS, "2026-10-29", -WEEK - 2, "this")

const THURSDAY = once("2026-10-22T16:30:00Z")
const GONE = "gone"

type Case = [name: string, opened: Shown, now: SeriesContent, expected: string]

const STARTED_TO_REPEAT: Case[] = [
  ["nothing else changed", THURSDAY, BASKETS, "2026-10-22 18:30 Basket"],
  [
    "its date was changed",
    THURSDAY,
    change(BASKETS, "2026-10-22", 0, "this"),
    "2026-10-22 18:30 Match",
  ],
  [
    "its date was moved to another day",
    THURSDAY,
    change(BASKETS, "2026-10-22", 48, "this"),
    "2026-10-24 18:30 Match",
  ],
  [
    "its date got a task",
    THURSDAY,
    giveTask(BASKETS, "2026-10-22"),
    "2026-10-22 18:30 Basket",
  ],
  ["its date was removed", THURSDAY, remove(BASKETS, "2026-10-22"), GONE],
  [
    "another date was moved to its day",
    THURSDAY,
    TWO_ON_THURSDAY,
    "2026-10-22 18:30 Basket",
  ],
  [
    "another date was moved to its day, and its own was removed",
    THURSDAY,
    { ...remove(BASKETS, "2026-10-22"), events: TWO_ON_THURSDAY.events },
    GONE,
  ],
  [
    "the series was cut on its day",
    THURSDAY,
    HANDBALL,
    "2026-10-22 18:30 Handball",
  ],
  [
    "the series was cut on its day, and the first part has no date left",
    THURSDAY,
    {
      ...HANDBALL,
      marks: [{ date: { event: BASKET.id, day: "2026-10-15" }, hidden: true }],
    },
    "2026-10-22 18:30 Handball",
  ],
  [
    "the series was cut on its day, and the first part is gone",
    THURSDAY,
    NO_FIRST_PART,
    "2026-10-22 18:30 Handball",
  ],
  [
    "it moved to Fridays, and another date to its day",
    once("2026-10-30T17:30:00Z"),
    ON_FRIDAY,
    "2026-10-30 18:30 Basket",
  ],
  [
    "it moved to Fridays, another date to its day, and its own was removed",
    once("2026-10-30T17:30:00Z"),
    {
      ...ON_FRIDAY,
      marks: remove(FRIDAYS, "2026-10-30").marks,
    },
    GONE,
  ],
  [
    "the whole series is on another day",
    THURSDAY,
    change(BASKETS, "2026-10-15", 24, "all"),
    GONE,
  ],
  [
    "two parts of the series each have a date there",
    THURSDAY,
    change(BASKETS, "2026-10-29", -WEEK - 1, "following"),
    GONE,
  ],
  [
    "two devices cut the series on its day, and one part is on another day",
    once("2026-10-29T17:30:00Z"),
    TWO_CUTS,
    GONE,
  ],
  [
    "the rule has another clock, and two dates on its day: the first one",
    once("2026-10-24T22:30:00Z"),
    DAILY,
    "2026-10-25 00:30 Basket",
  ],
  [
    "the rule has another clock, and two dates on its day: the last one",
    once("2026-10-25T22:30:00Z"),
    DAILY,
    "2026-10-25 23:30 Basket",
  ],
  [
    "the rule has another clock, and its date got a task",
    once("2026-10-24T22:30:00Z"),
    giveTask(DAILY, "2026-10-25"),
    "2026-10-25 00:30 Basket",
  ],
  [
    "the rule has another clock, and its date was removed",
    once("2026-10-24T22:30:00Z"),
    remove(DAILY, "2026-10-25"),
    GONE,
  ],
  [
    "it moved from the first minute of a long day to its last hour",
    once("2026-10-24T22:01:00Z"),
    LATE,
    "2026-10-25 23:30 Basket",
  ],
]

const DATE_OF_A_SERIES: Case[] = [
  [
    "it was moved",
    datedOn(BASKETS, "2026-10-29"),
    TWO_ON_THURSDAY,
    "2026-10-22 17:30 Match",
  ],
  [
    "the series was cut before it",
    datedOn(BASKETS, "2026-10-29"),
    HANDBALL,
    "2026-10-29 18:30 Handball",
  ],
  [
    "the first part is gone",
    datedOn(BASKETS, "2026-10-29"),
    NO_FIRST_PART,
    "2026-10-29 18:30 Handball",
  ],
  [
    "two devices cut the series there",
    datedOn(BASKETS, "2026-10-29"),
    TWO_CUTS,
    GONE,
  ],
  [
    "two devices cut the series there, and it is one of the two",
    datedOn(TWO_CUTS, "2026-10-29"),
    TWO_CUTS,
    "2026-10-29 18:30 Handball",
  ],
  [
    "it was removed",
    datedOn(BASKETS, "2026-10-29"),
    remove(BASKETS, "2026-10-29"),
    GONE,
  ],
  [
    "the event shows once, on its day",
    datedOn(BASKETS, "2026-10-15"),
    ALONE,
    "2026-10-15 18:30 Basket",
  ],
  [
    "the event shows once, on another day",
    datedOn(BASKETS, "2026-10-29"),
    ALONE,
    GONE,
  ],
]

const check = (
  _: string,
  opened: Shown,
  now: SeriesContent,
  wanted: string,
) => {
  const shown = findShown(now, opened, STUDENT)
  expect(shown ? textOf(shown.event, shown.startsAt) : GONE).toBe(wanted)
}

describe("the date that was open", () => {
  it.each(STARTED_TO_REPEAT)("started to repeat, and %s", check)
  it.each(DATE_OF_A_SERIES)("is one of a series, and %s", check)

  it("is an event that shows once, wherever it is now", () => {
    const moved = findShown(ALONE, once("2026-10-29T17:30:00Z"), STUDENT)
    expect(moved?.startsAt).toEqual(BASKET.time.startsAt)
  })
})
