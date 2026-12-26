import {
  type SeenDate,
  seenOf,
  type SeriesAnswer,
  type SeriesContent,
  type SeriesEvent,
} from "../src/events"
import {
  BASKETS,
  changeOn,
  dateOn,
  editElsewhere,
  mergeOf,
  requestOn,
} from "./basketDates"

// What an open screen shows once the edits of other devices arrived. The rules and both
// apps play each case in their own store. A date that is gone by mistake costs one tap, and
// a task on another date costs more: it is that date or nothing.

export const GONE = "gone"

export type OpenDateCase = {
  name: string
  opened: SeenDate
  /** What is stored after each sync. */
  syncs: readonly [SeriesContent, ...SeriesContent[]]
  /** What the screen shows at the end: its hours in Paris and its title. */
  shown: {
    /** All arrived in one sync. */
    inOne: string
    /** One sync after the other. A date that is missing after one is gone for good. */
    apart: string
    /** The same within the half second where a missing date can come back. */
    quickly: string
  }
}

type Shown = string | Partial<OpenDateCase["shown"]>

const caseOf = (
  name: string,
  opened: SeenDate,
  syncs: OpenDateCase["syncs"],
  shown: Shown,
): OpenDateCase => {
  if (typeof shown === "string")
    return {
      name,
      opened,
      syncs,
      shown: { inOne: shown, apart: shown, quickly: shown },
    }
  const { inOne = GONE, apart = GONE, quickly = apart } = shown
  return { name, opened, syncs, shown: { inOne, apart, quickly } }
}

const [BASKET] = BASKETS.events as [SeriesEvent]

/** An ordinary event that was open when it started at this moment. */
const once = (shownAt: string): SeenDate => ({
  event: BASKET.id,
  isOnce: true,
  shownAt: new Date(shownAt),
  name: null,
})
/** A date of a day that can have two of them, by when it starts. */
const dailyAt = (shownAt: string): SeenDate => ({
  event: BASKET.id,
  isOnce: false,
  shownAt: new Date(shownAt),
  name: { event: BASKET.id, day: shownAt.slice(0, 10) },
})
const datedOn = (content: SeriesContent, day: string) =>
  seenOf(dateOn(content, day))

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
const without = (content: SeriesContent, title: string): SeriesContent => ({
  ...content,
  events: content.events.filter((event) => event.title !== title),
})

const WEEK = 7 * 24
/** Alone on 15 October. */
const ALONE = contentWith({ repeat: null })
const ON_22 = {
  startsAt: new Date("2026-10-22T16:30:00Z"),
  endsAt: new Date("2026-10-22T18:00:00Z"),
}

/** The ordinary event of 22 October, once it repeats. */
const FROM_22 = contentWith({
  time: ON_22,
  repeat: { ...BASKET.repeat, from: "2026-10-22" },
})
/** The one of 5 November is on 22 October too, before the usual one. */
const TWO_FROM_22 = change(FROM_22, "2026-11-05", -2 * WEEK - 2, "this")

/** At 00:30 in Paris, every day in UTC: 25 October has 25 hours, and two dates in Paris. */
const DAILY = contentWith({
  time: {
    startsAt: new Date("2026-10-24T22:30:00Z"),
    endsAt: new Date("2026-10-24T22:45:00Z"),
  },
  repeat: { ...BASKET.repeat, from: "2026-10-24", unit: "day", zone: "UTC" },
})
const DAILY_ONCE: SeriesContent = {
  ...DAILY,
  events: [{ ...DAILY.events[0]!, repeat: null }],
}
/** On Sundays at 23:30, with the day that has 25 hours. */
const LATE = contentWith({
  time: {
    startsAt: new Date("2026-10-25T22:30:00Z"),
    endsAt: new Date("2026-10-25T22:45:00Z"),
  },
  repeat: { ...BASKET.repeat, from: "2026-10-25" },
})

const HANDBALL = change(BASKETS, "2026-10-22", 0, "following", "Handball")

/** "Never" on this date: it shows alone, and the dates after it are gone. */
function stop(
  content: SeriesContent,
  day: string,
  title = "Alone",
): SeriesContent {
  const request = changeOn(content, day, 0, title)
  if (request.edit.do !== "change") throw new Error("Not a change")
  const edit = { ...request.edit, repeat: null }
  return editElsewhere(content, { ...request, edit }, "following")
}

/** A series ends on another day. */
const until = (
  content: SeriesContent,
  title: string,
  last: string,
): SeriesContent => ({
  ...content,
  events: content.events.map((event) =>
    event.title === title
      ? { ...event, repeat: { ...event.repeat, until: last } }
      : event,
  ),
})

/** Two devices changed the title from 29 October on: both parts have the same names. */
const TWO_PARTS = mergeOf(
  BASKETS,
  change(BASKETS, "2026-10-29", 0, "following", "Handball"),
  change(BASKETS, "2026-10-29", 0, "following", "Swimming"),
)
const SWIMMING_ENDS = until(TWO_PARTS, "Swimming", "2026-11-05")
const partOn = (content: SeriesContent, title: string, day: string) => {
  const event = content.events.find((one) => one.title === title)!
  return { ...datedOn(content, day), event: event.id }
}

/** Two devices cut the series there: Handball on Thursday, and Swimming on Wednesday. */
const TWO_CUTS = mergeOf(
  BASKETS,
  change(BASKETS, "2026-10-29", 0, "following", "Handball"),
  change(BASKETS, "2026-10-29", -24, "following", "Swimming"),
)

const A_WEEK_LATER = change(BASKETS, "2026-10-15", WEEK, "all", "Basket")

/** The date of 15 October has a task. Then it moves to the 12th. */
const WITH_TASK_15 = giveTask(BASKETS, "2026-10-15")
const MOVED_TO_12 = change(WITH_TASK_15, "2026-10-15", -72, "this", "Basket")
/** On Mondays and Thursdays from the 12th, and the changed date has that name since. */
const MONDAYS_TOO: SeriesContent = {
  ...MOVED_TO_12,
  events: MOVED_TO_12.events.map((event) =>
    event.repeat
      ? {
          ...event,
          time: {
            startsAt: new Date("2026-10-12T16:30:00Z"),
            endsAt: new Date("2026-10-12T18:00:00Z"),
          },
          repeat: { ...event.repeat, from: "2026-10-12", weekdays: [1, 4] },
        }
      : { ...event, partOf: { event: BASKET.id, day: "2026-10-12" } },
  ),
  marks: [],
}

const THURSDAY = once("2026-10-22T16:30:00Z")
const REMOVED = remove(FROM_22, "2026-10-22")
const EVERY_TWO_WEEKS = contentWith({
  repeat: { ...BASKET.repeat, every: 2 },
})

/** The ones that passed the search by the name of a date. */
export const REUSED_NAMES: readonly OpenDateCase[] = [
  caseOf(
    "1. two parts have the same names, and the one on screen ends",
    partOn(TWO_PARTS, "Handball", "2026-11-05"),
    [SWIMMING_ENDS, until(SWIMMING_ENDS, "Handball", "2026-10-29")],
    GONE,
  ),
  caseOf(
    "2. it moved by a week, showed once, and repeats again",
    datedOn(BASKETS, "2026-10-29"),
    [A_WEEK_LATER, FROM_22],
    "2026-10-29 18:30 Basket",
  ),
  caseOf(
    "3. it has a task and moves, and other weekdays give its old day again",
    datedOn(WITH_TASK_15, "2026-10-15"),
    [MOVED_TO_12, MONDAYS_TOO],
    "2026-10-12 18:30 Basket",
  ),
  caseOf(
    "4. it started to repeat, and its first date was removed",
    THURSDAY,
    [FROM_22, REMOVED],
    GONE,
  ),
  caseOf(
    "4. the same, and it shows once at the same moment again",
    THURSDAY,
    [REMOVED, contentWith({ repeat: null, time: ON_22 })],
    { inOne: "2026-10-22 18:30 Basket", quickly: "2026-10-22 18:30 Basket" },
  ),
  caseOf(
    "5. the first date alone is left, and it moved to the day on screen",
    datedOn(BASKETS, "2026-10-22"),
    [ALONE, contentWith({ repeat: null, time: ON_22 })],
    GONE,
  ),
  caseOf(
    "6. it repeats from another day, on its day too",
    THURSDAY,
    [BASKETS],
    "2026-10-22 18:30 Basket",
  ),
  caseOf(
    "6. it repeats from another day, and then only that one is left",
    THURSDAY,
    [BASKETS, ALONE],
    { inOne: "2026-10-15 18:30 Basket" },
  ),
  caseOf(
    "7. the same, and no date is on its day meanwhile",
    THURSDAY,
    [EVERY_TWO_WEEKS, ALONE],
    { inOne: "2026-10-15 18:30 Basket" },
  ),
]

const LATER_HOURS = change(BASKETS, "2026-10-15", 2, "all", "Basket")
const TASK_ON_29 = giveTask(BASKETS, "2026-10-29")
const CUT_ON_29 = change(BASKETS, "2026-10-29", 0, "following", "Handball")
/** A date of the part of Handball has a task, and both parts give its name. */
const SHARED = mergeOf(
  BASKETS,
  giveTask(
    change(BASKETS, "2026-10-29", 0, "following", "Handball"),
    "2026-11-05",
  ),
  change(BASKETS, "2026-10-29", 0, "following", "Swimming"),
)
const [OWN_29] = TASK_ON_29.events.filter(({ partOf }) => partOf)

/** What another device does to that date, and its undo. */
export const SIMPLE_CHANGES: readonly OpenDateCase[] = [
  caseOf(
    "all of them have new hours",
    datedOn(BASKETS, "2026-10-29"),
    [LATER_HOURS],
    "2026-10-29 20:30 Basket",
  ),
  caseOf(
    "all of them had new hours, and it was undone",
    datedOn(BASKETS, "2026-10-29"),
    [LATER_HOURS, BASKETS],
    "2026-10-29 18:30 Basket",
  ),
  caseOf(
    "it has a task",
    datedOn(BASKETS, "2026-10-29"),
    [TASK_ON_29],
    // It is an event of its own there. Only the edits of this device say which one.
    GONE,
  ),
  caseOf(
    "it had a task, and it was undone",
    datedOn(BASKETS, "2026-10-29"),
    [TASK_ON_29, BASKETS],
    { inOne: "2026-10-29 18:30 Basket", quickly: "2026-10-29 18:30 Basket" },
  ),
  caseOf(
    "its mark arrives before the event that takes its place",
    datedOn(BASKETS, "2026-10-29"),
    [remove(BASKETS, "2026-10-29"), TASK_ON_29],
    GONE,
  ),
  caseOf(
    "it has a task, and then all have new hours",
    datedOn(BASKETS, "2026-10-29"),
    [TASK_ON_29, change(TASK_ON_29, "2026-10-29", 2, "all", "Basket")],
    GONE,
  ),
  caseOf(
    "two devices gave it a task, without knowing",
    datedOn(BASKETS, "2026-10-29"),
    [
      {
        ...TASK_ON_29,
        events: [...TASK_ON_29.events, { ...OWN_29!, id: "other" }],
      },
    ],
    GONE,
  ),
  ...[
    { title: "Match" },
    { location: "Gym" },
    { description: "Shoes" },
    { exam: "yes" } as const,
    { color: "#000000" },
    { time: { ...OWN_29!.time, endsAt: new Date("2026-10-29T18:45:00Z") } },
  ].map((values) =>
    caseOf(
      `it is an event of its own, with another ${Object.keys(values).join()}`,
      datedOn(BASKETS, "2026-10-29"),
      [
        {
          ...TASK_ON_29,
          events: TASK_ON_29.events.map((event) =>
            event === OWN_29 ? { ...event, ...values } : event,
          ),
        },
      ],
      GONE,
    ),
  ),
  caseOf(
    "it is a date of two parts, and one of them has another title",
    datedOn(SHARED, "2026-11-05"),
    [
      editElsewhere(
        SHARED,
        {
          ...changeOn(SHARED, "2026-11-12", 0, "Volley"),
          ...partOn(SHARED, "Swimming", "2026-11-12"),
        },
        "all",
      ),
    ],
    "2026-11-05 18:30 Handball",
  ),
  caseOf(
    "the series was cut there",
    datedOn(BASKETS, "2026-10-29"),
    [CUT_ON_29],
    GONE,
  ),
  caseOf(
    "the series was cut there, and it was undone",
    datedOn(BASKETS, "2026-10-29"),
    [CUT_ON_29, BASKETS],
    { inOne: "2026-10-29 18:30 Basket", quickly: "2026-10-29 18:30 Basket" },
  ),
  caseOf(
    "it moved to another day, and it was undone",
    datedOn(BASKETS, "2026-10-29"),
    [change(BASKETS, "2026-10-29", 48, "this"), BASKETS],
    { inOne: "2026-10-29 18:30 Basket", quickly: "2026-10-29 18:30 Basket" },
  ),
  caseOf(
    "another part of the same names has a task there",
    partOn(TWO_PARTS, "Handball", "2026-11-05"),
    [
      editElsewhere(
        TWO_PARTS,
        { ...partOn(TWO_PARTS, "Swimming", "2026-11-05"), edit: { do: "own" } },
        "this",
      ),
    ],
    // That edit makes Swimming a series of its own.
    "2026-11-05 18:30 Handball",
  ),
]

/** An ordinary event that was open on Thursday 22 October. */
export const STARTED_TO_REPEAT: readonly OpenDateCase[] = [
  ["nothing else changed", FROM_22, "2026-10-22 18:30 Basket"],
  ["its date was changed", change(FROM_22, "2026-10-22", 0, "this"), GONE],
  ["its date was moved", change(FROM_22, "2026-10-22", 48, "this"), GONE],
  ["its date got a task", giveTask(FROM_22, "2026-10-22"), GONE],
  ["another date was moved to its day", TWO_FROM_22, "2026-10-22 18:30 Basket"],
  [
    "another date was moved to its day, and its own was removed",
    { ...REMOVED, events: TWO_FROM_22.events },
    GONE,
  ],
  [
    "the series was cut after it",
    change(FROM_22, "2026-10-29", 0, "following"),
    "2026-10-22 18:30 Basket",
  ],
  ["it is the first date of another part of the series", HANDBALL, GONE],
  [
    "the whole series is on another day",
    change(FROM_22, "2026-10-22", 24, "all"),
    GONE,
  ],
].map(([name, now, shown]) =>
  caseOf(
    `an event that showed once: ${name as string}`,
    THURSDAY,
    [now as SeriesContent],
    shown as string,
  ),
)

const TWO_ON_THURSDAY = change(BASKETS, "2026-10-29", -WEEK - 2, "this")

export const OTHER_CASES: readonly OpenDateCase[] = [
  caseOf(
    "an event that shows once moved",
    once("2026-10-29T17:30:00Z"),
    [ALONE],
    "2026-10-15 18:30 Basket",
  ),
  caseOf(
    "a day with two dates, and the rule has another clock: the first one",
    once("2026-10-24T22:30:00Z"),
    [DAILY],
    "2026-10-25 00:30 Basket",
  ),
  caseOf(
    "a day with two dates, and the rule has another clock: the last one",
    dailyAt("2026-10-25T22:30:00Z"),
    [DAILY],
    "2026-10-25 23:30 Basket",
  ),
  caseOf(
    "a day with two dates: only the first one is left",
    dailyAt("2026-10-25T22:30:00Z"),
    [remove(DAILY, "2026-10-26"), DAILY_ONCE],
    GONE,
  ),
  caseOf(
    "a day with two dates: the first one was removed",
    dailyAt("2026-10-24T22:30:00Z"),
    [remove(DAILY, "2026-10-25")],
    GONE,
  ),
  caseOf(
    "a rule of another clock has new hours, on the day before for the student",
    dailyAt("2026-10-24T22:30:00Z"),
    [change(DAILY, "2026-10-26", -6, "all", "Basket")],
    GONE,
  ),
  caseOf(
    "it repeats at the last hour of its long day",
    once("2026-10-24T22:01:00Z"),
    [LATE],
    "2026-10-25 23:30 Basket",
  ),
  caseOf(
    "it moved to the day of another date",
    datedOn(BASKETS, "2026-10-29"),
    [TWO_ON_THURSDAY],
    GONE,
  ),
  caseOf(
    "the series was cut before it",
    datedOn(BASKETS, "2026-10-29"),
    [HANDBALL],
    GONE,
  ),
  caseOf(
    "it is one of two parts that two devices made",
    partOn(TWO_CUTS, "Handball", "2026-10-29"),
    [TWO_CUTS],
    "2026-10-29 18:30 Handball",
  ),
  caseOf(
    "it is in a part that becomes a series of its own",
    datedOn(TWO_CUTS, "2026-11-05"),
    [change(TWO_CUTS, "2026-10-29", 0, "all", "Volley")],
    "2026-11-05 18:30 Volley",
  ),
  caseOf(
    "it was in a part that is deleted since",
    partOn(TWO_CUTS, "Handball", "2026-10-29"),
    [without(TWO_CUTS, "Handball")],
    GONE,
  ),
  caseOf(
    "it was removed",
    datedOn(BASKETS, "2026-10-29"),
    [remove(BASKETS, "2026-10-29")],
    GONE,
  ),
  caseOf(
    "the event shows once, on its day",
    datedOn(BASKETS, "2026-10-15"),
    [ALONE],
    GONE,
  ),
  caseOf(
    "the event shows once, on another day",
    datedOn(BASKETS, "2026-10-29"),
    [ALONE],
    GONE,
  ),
  caseOf(
    "the part it was in shows once, and the first one goes on over it",
    datedOn(HANDBALL, "2026-10-29"),
    [until(stop(HANDBALL, "2026-10-22"), "Basket", "2026-12-17")],
    GONE,
  ),
  caseOf(
    "the series stops on it, and it shows alone",
    datedOn(BASKETS, "2026-10-29"),
    [stop(BASKETS, "2026-10-29", "Basket")],
    GONE,
  ),
  caseOf(
    "the series stops on the one before",
    datedOn(BASKETS, "2026-10-29"),
    [stop(BASKETS, "2026-10-22")],
    GONE,
  ),
]

export const OPEN_DATE_CASES: readonly OpenDateCase[] = [
  ...REUSED_NAMES,
  ...SIMPLE_CHANGES,
  ...STARTED_TO_REPEAT,
  ...OTHER_CASES,
]

const inParis = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Europe/Paris",
  dateStyle: "short",
  timeStyle: "short",
})
export const lineOf = (title: string, startsAt: Date) =>
  `${inParis.format(startsAt)} ${title}`

/** What a screen finds of what is stored. `isAway`: the date was missing just before. */
export type Look = (
  content: SeriesContent,
  seen: SeenDate,
  isAway: boolean,
) => Looked | Promise<Looked>

type Looked = { line: string; seen: SeenDate } | null

/** Plays a case as a screen does, and says what it shows at the end. */
export async function playCase(
  { opened, syncs }: OpenDateCase,
  how: keyof OpenDateCase["shown"],
  look: Look,
): Promise<string> {
  let seen = opened
  let line: string = GONE
  let isAway = false
  for (const now of how === "inOne" ? syncs.slice(-1) : syncs) {
    const found = await look(now, seen, isAway)
    line = found?.line ?? GONE
    if (found) seen = found.seen
    else if (how !== "quickly") return GONE
    isAway = !found
  }
  return line
}
