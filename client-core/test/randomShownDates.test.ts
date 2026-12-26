import { describe, expect, it } from "vitest"
import {
  askAbout,
  dateFormValuesOf,
  datesBetween,
  familyOf,
  findFollowed,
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

const move = (time: Date, hours: number) =>
  new Date(time.getTime() + hours * HOUR_MS)

function pickEdit(
  random: Random,
  date: ShownDate<SeriesEvent>,
  target: Date,
): { edit: SeriesEdit; answer: SeriesAnswer } {
  const kind = random.upTo(7)
  const answer = random.pick(ANSWERS)
  if (kind === 0) return { edit: { do: "own" }, answer }
  if (kind <= 2) return { edit: { do: "delete" }, answer }
  const opened = dateFormValuesOf(date)
  if (kind === 3) {
    // "Never", with the same hours or with other ones.
    const form = { opened, saved: { ...opened } }
    if (random.isTrue(0.3)) form.saved.startsAt = move(opened.startsAt, -1)
    const edit: SeriesEdit = { do: "change", form, repeat: null }
    return { edit, answer: "following" }
  }
  if (kind === 4) {
    const startsAt = move(opened.startsAt, WEEK)
    const saved = { ...opened, startsAt, endsAt: move(opened.endsAt, WEEK) }
    return { edit: { do: "change", form: { opened, saved } }, answer: "all" }
  }
  // Often to the day that is open, where it must not be taken for the open date.
  const hours = random.isTrue(0.4)
    ? (target.getTime() - opened.startsAt.getTime()) / HOUR_MS - random.upTo(2)
    : random.pick(HOURS)
  const saved = {
    ...opened,
    title: random.pick(["Handball", "Swimming", opened.title]),
    startsAt: move(opened.startsAt, hours),
    endsAt: move(opened.endsAt, hours),
  }
  return { edit: { do: "change", form: { opened, saved } }, answer }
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
  const { edit, answer: picked } = pickEdit(random, date, target)
  const request: SeriesRequest = {
    open: { event: date.event.id, day: date.day },
    shownAt: date.startsAt,
    edit,
  }
  const asked = askAbout(content, request, STUDENT, NOW)
  if (!asked) return content
  const { question } = asked
  const answer = question.ask === "choose" ? picked : question.answer
  const ids = { ...createIds(), newId: () => `made ${(made += 1)}` }
  const planned = planAnswer(content, request, { asked, answer, ids }, STUDENT)
  return planned ? receiveAll(content, planned.plan.writes) : content
}

/** The event starts to repeat, on its day or on another one, on any clock. */
function repeatFrom(random: Random, event: SeriesEvent): SeriesEvent {
  const zone = random.pick(ZONES)
  const later = random.pick([0, 0, 0, -WEEK, -24, 24])
  const { startsAt, endsAt } = event.time
  const time = { startsAt: move(startsAt, later), endsAt: move(endsAt, later) }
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

const familyIn = ({ events }: SeriesContent, event: string) => {
  const own = events.find(({ id }) => id === event)
  return own ? familyOf(own) : event
}

type Shown = Pick<SeriesRequest, "open" | "shownAt">
const keyOf = ({ event, startsAt }: ShownDate<SeriesEvent>) =>
  `${event.id} ${startsAt.toISOString()}`

/** The date that was open, found by its name alone. "gone" when it can be two, or none. */
function dateNamed(
  now: SeriesContent,
  { open, shownAt }: Shown,
  family: string,
): string {
  const own = now.events.find(({ id }) => id === open.event)
  // Nothing says the series of an event that is gone, but the first one names it.
  if (!own && family !== open.event) return "gone"
  const dates = datesOf(now)
  const alone = dates.find(
    ({ event, day }) => event.id === open.event && day === null,
  )
  // Known by its id. Once it repeats no more it says no day, and only the same moment
  // tells that it is the date that was open.
  if (alone) {
    const isLeft = alone.startsAt.getTime() === shownAt.getTime()
    return open.day === null || isLeft ? keyOf(alone) : "gone"
  }
  const given = open.day === null ? givenAt(now, family, shownAt) : []
  const names = open.day === null ? given.map(({ day }) => day) : [open.day]
  if (new Set(names).size !== 1) return "gone"
  const named = dates.filter(
    ({ event, day }) =>
      familyOf(event) === family && day !== null && day === names[0],
  )
  const itself = named.filter(
    ({ event }) =>
      event.id === open.event &&
      (open.day !== null || given.some((date) => date.event === event)),
  )
  const right = itself.length > 0 ? itself : named
  return right.length === 1 ? keyOf(right[0]!) : "gone"
}

const count = { found: 0, gone: 0, decoys: 0, stopped: 0, followed: 0 }

/** What is wrong in this round, if anything is. */
function playRound(seed: number): string | null {
  const random = createRandom(seed)
  const startsAt = new Date(random.pick(STARTS))
  const event = { ...BASKET, time: { startsAt, endsAt: move(startsAt, 1) } }
  const alone = { ...BASKETS, events: [{ ...event, repeat: null }] }
  const series = { ...BASKETS, events: [repeatFrom(random, event)] }
  const isOnce = random.isTrue(0.6)
  const before = isOnce ? alone : editAnyDate(random, series, startsAt)
  const dates = datesOf(before)
  if (dates.length === 0) return null
  const date = random.pick(dates)
  const openedAs = date.event.id
  let last: Shown = {
    open: { event: openedAs, day: date.day },
    shownAt: date.startsAt,
  }
  let family = familyOf(date.event)

  let now = isOnce ? series : before
  // The details stay open, and what other devices did arrives several times.
  for (let step = 1; step <= 3; step += 1) {
    for (let left = random.upTo(4); left > 0; left -= 1) {
      const one = editAnyDate(random, now, last.shownAt)
      // Another device can edit the same dates without knowing.
      now = random.isTrue(0.4)
        ? mergeOf(now, one, editAnyDate(random, now, last.shownAt))
        : one
    }
    let wanted = dateNamed(now, last, family)
    const shown = findShown(now, last, STUDENT)
    const found = shown ? keyOf(shown) : "gone"
    if (found !== wanted) return `${seed}.${step}: ${found} and not ${wanted}`

    const { day } = last.open
    if (wanted === "gone" && day !== null)
      wanted = dateNamed(
        now,
        { ...last, open: { event: openedAs, day } },
        familyIn(now, openedAs),
      )
    const followed = findFollowed(now, { ...last, openedAs }, STUDENT)
    const place = followed ? keyOf(followed) : "gone"
    if (place !== wanted)
      return `${seed}.${step}: follows to ${place} and not ${wanted}`

    count[followed ? "found" : "gone"] += 1
    const isDecoy = (other: ShownDate<SeriesEvent>) =>
      familyOf(other.event) === family &&
      STUDENT.isSameDay(other.startsAt, last.shownAt) &&
      keyOf(other) !== place
    if (datesOf(now).some(isDecoy)) count.decoys += 1
    if (!followed) return null
    if (day !== null && followed.day === null) count.stopped += 1
    if (step > 1) count.followed += 1
    last = {
      open: { event: followed.event.id, day: followed.day },
      shownAt: followed.startsAt,
    }
    family = familyOf(followed.event)
  }
  return null
}

describe(
  "the date that was open, after random edits",
  { timeout: 60_000 },
  () => {
    it("is the one with its name, or nothing", () => {
      const faults: string[] = []
      for (let seed = 1; seed <= ROUNDS; seed += 1) {
        const fault = playRound(seed)
        if (fault) faults.push(fault)
      }
      expect(faults).toEqual([])
      // The run says nothing when all are gone, or when no other date can be taken.
      const { stopped, ...often } = count
      expect(Math.min(...Object.values(often))).toBeGreaterThan(ROUNDS / 10)
      expect(stopped).toBeGreaterThan(0)
    })
  },
)
