import { describe, expect, it } from "vitest"
import {
  askAbout,
  dateFormValuesOf,
  datesBetween,
  familyOf,
  findShown,
  planAnswer,
  type SeriesAnswer,
  type SeriesContent,
  type SeriesEdit,
  type SeriesEvent,
  type SeriesRequest,
  type ShownDate,
} from "../src/events"
import { BASKETS, mergeOf, NOW, STUDENT } from "./basketDates"
import { clock, createIds, receiveAll } from "./seriesEdits"
import { createRandom, type Random } from "./sync/simulator/script"

// A date is open, and random edits of other devices arrive in one go. What comes back has
// the name of that date, or nothing does. The name is found here in another way than in
// `findSame`: from the days that the rules give, without the marks and the changed dates.

const ROUNDS = 400
/** The dates that the edits move stay in it. */
const RANGE = { from: new Date("2026-01-01"), to: new Date("2027-12-31") }
const HOUR_MS = 60 * 60 * 1000
const WEEK = 7 * 24
const [BASKET] = BASKETS.events as [SeriesEvent]

const ZONES = ["Europe/Paris", "UTC", "America/New_York", "Pacific/Auckland"]
/** Most of them near midnight, or near the hour that Paris has twice. */
const STARTS = [
  "2026-10-08T16:30:00Z",
  "2026-10-22T22:15:00Z",
  "2026-10-23T21:45:00Z",
  "2026-10-24T22:30:00Z",
  "2026-10-25T00:30:00Z",
]
const HOURS = [
  0,
  0,
  1,
  -1,
  5,
  -5,
  24,
  -24,
  48,
  WEEK,
  -WEEK,
  3 - WEEK,
  WEEK - 30,
]
const ANSWERS: readonly SeriesAnswer[] = ["this", "this", "following", "all"]

const formats = new Map(
  ZONES.map((timeZone) => [
    timeZone,
    new Intl.DateTimeFormat("sv-SE", { timeZone }),
  ]),
)
const dayIn = (zone: string, instant: Date) =>
  formats.get(zone)!.format(instant)

const datesOf = (content: SeriesContent) => datesBetween(content, RANGE, clock)

function pickEdit(
  random: Random,
  date: ShownDate<SeriesEvent>,
  target: Date,
): SeriesEdit {
  const kind = random.upTo(5)
  if (kind === 0) return { do: "own" }
  if (kind <= 2) return { do: "delete" }
  const opened = dateFormValuesOf(date)
  // Often to the day that is open, where it must not be taken for the open date.
  const move = random.isTrue(0.4)
    ? target.getTime() - opened.startsAt.getTime() - random.upTo(2) * HOUR_MS
    : random.pick(HOURS) * HOUR_MS
  const saved = {
    ...opened,
    title: random.pick(["Handball", "Swimming", opened.title]),
    startsAt: new Date(opened.startsAt.getTime() + move),
    endsAt: new Date(opened.endsAt.getTime() + move),
  }
  return { do: "change", form: { opened, saved } }
}

let made = 0

/** The content after an edit of any date by another device. The same when it cannot be. */
function editAnyDate(
  random: Random,
  content: SeriesContent,
  target: Date,
): SeriesContent {
  const dates = datesOf(content)
  if (dates.length === 0) return content
  const date = random.pick(dates)
  const request: SeriesRequest = {
    open: { event: date.event.id, day: date.day },
    shownAt: date.startsAt,
    edit: pickEdit(random, date, target),
  }
  const asked = askAbout(content, request, STUDENT, NOW)
  if (!asked) return content
  const { question } = asked
  const answer =
    question.ask === "choose" ? random.pick(ANSWERS) : question.answer
  const ids = { ...createIds(), newId: () => `made ${(made += 1)}` }
  const planned = planAnswer(content, request, { asked, answer, ids }, STUDENT)
  return planned ? receiveAll(content, planned.plan.writes) : content
}

/** The event starts to repeat, on its day or on another one, on any clock. */
function repeatFrom(random: Random, event: SeriesEvent): SeriesEvent {
  const zone = random.pick(ZONES)
  const later = random.pick([0, 0, 0, -WEEK, -24, 24]) * HOUR_MS
  const move = (time: Date) => new Date(time.getTime() + later)
  const { startsAt, endsAt } = event.time
  const time = { startsAt: move(startsAt), endsAt: move(endsAt) }
  return {
    ...event,
    time,
    repeat: {
      from: dayIn(zone, time.startsAt),
      shift: 0,
      every: 1,
      unit: random.pick(["day", "week"]),
      weekdays: null,
      until: "2026-11-20",
      zone,
    },
  }
}

/** Whether a rule puts this date on the day of that moment, on its own clock. */
function isThere(
  { event, startsAt }: ShownDate<SeriesEvent>,
  instant: Date,
): boolean {
  const { zone } = event.repeat as { zone: string }
  return dayIn(zone, startsAt) === dayIn(zone, instant)
}

/** Every date that the rules of a family give there, removed and changed ones too. */
const givenAt = (content: SeriesContent, family: string, instant: Date) =>
  datesOf({
    ...content,
    events: content.events.filter(
      (event) => event.repeat && familyOf(event) === family,
    ),
    marks: [],
  }).filter((date) => isThere(date, instant))

function playRound(seed: number) {
  const random = createRandom(seed)
  const startsAt = new Date(random.pick(STARTS))
  const endsAt = new Date(startsAt.getTime() + HOUR_MS)
  const event = { ...BASKET, time: { startsAt, endsAt }, repeat: null }
  const alone = { ...BASKETS, events: [event as SeriesEvent] }
  const series = { ...BASKETS, events: [repeatFrom(random, event)] }
  const isOnce = random.isTrue(0.6)
  const before = isOnce ? alone : editAnyDate(random, series, startsAt)
  const dates = datesOf(before)
  if (dates.length === 0) return null
  const date = random.pick(dates)
  const opened = {
    open: { event: date.event.id, day: date.day },
    shownAt: date.startsAt,
  }

  let now = isOnce ? series : before
  for (let left = random.upTo(4); left > 0; left -= 1) {
    const one = editAnyDate(random, now, date.startsAt)
    // Another device can edit the same dates without knowing.
    now = random.isTrue(0.4)
      ? mergeOf(now, one, editAnyDate(random, now, date.startsAt))
      : one
  }
  return { opened, family: familyOf(date.event), now }
}

const keyOf = ({ event, startsAt }: ShownDate<SeriesEvent>) =>
  `${event.id} ${startsAt.toISOString()}`

describe(
  "the date that was open, after random edits",
  { timeout: 60_000 },
  () => {
    it("is the one with its name, or nothing", () => {
      const count = { found: 0, gone: 0, decoys: 0 }
      const faults: string[] = []
      for (let seed = 1; seed <= ROUNDS; seed += 1) {
        const round = playRound(seed)
        if (!round) continue
        const { opened, family, now } = round
        const { open, shownAt } = opened
        const shown = findShown(now, opened, STUDENT)
        const given = open.day === null ? givenAt(now, family, shownAt) : []
        const names =
          open.day === null ? given.map(({ day }) => day) : [open.day]
        const isOneName = new Set(names).size === 1
        const dates = datesOf(now).filter(
          (date) => familyOf(date.event) === family,
        )
        const named = dates.filter(
          ({ day }) => day !== null && names[0] === day,
        )
        const itself = named.filter(
          ({ event }) =>
            event.id === open.event &&
            (open.day !== null || given.some((date) => date.event === event)),
        )
        const right = itself.length > 0 ? itself : named
        // Nothing says the series of an event that is gone, but the first one names it.
        const isKnown =
          family === open.event ||
          now.events.some(({ id }) => id === open.event)
        const wanted =
          isKnown && isOneName && right.length === 1 ? keyOf(right[0]!) : "gone"
        const found = shown ? keyOf(shown) : "gone"
        // An event of its own that no rule gives any more is known by its id.
        const isItself = shown?.day === null && shown.event.id === open.event
        if (found !== wanted && !isItself)
          faults.push(`${seed}: ${found} and not ${wanted}`)
        count[shown ? "found" : "gone"] += 1
        if (
          dates.some(
            (date) =>
              STUDENT.isSameDay(date.startsAt, shownAt) &&
              keyOf(date) !== found,
          )
        )
          count.decoys += 1
      }
      expect(faults).toEqual([])
      // The run says nothing when all are gone, or when no other date can be taken.
      expect(Math.min(count.found, count.gone, count.decoys)).toBeGreaterThan(
        ROUNDS / 10,
      )
    })
  },
)
