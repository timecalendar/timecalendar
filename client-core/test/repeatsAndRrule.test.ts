import { RRule } from "rrule"
import { describe, expect, it } from "vitest"
import {
  datesBetween,
  intlClock,
  nextDate,
  readRepeat,
  type Repeat,
  untilAfterTimes,
} from "../src/events"
import { createRandom, type Random } from "./sync/simulator/script"

// The plain rules, compared with another package that reads the calendar standard. An
// event at 10:00 in UTC, so that no clock and no name of a date comes between the two.

const DAY_MS = 24 * 60 * 60 * 1000
const HOUR_MS = 60 * 60 * 1000
const RULES = 2000
const FREQUENCIES = {
  day: RRule.DAILY,
  week: RRule.WEEKLY,
  month: RRule.MONTHLY,
  year: RRule.YEARLY,
}

const after = (date: Date, days: number) =>
  new Date(date.getTime() + days * DAY_MS)
const dayOf = (date: Date) => date.toISOString().slice(0, 10)

function drawRule(random: Random) {
  const start = after(new Date("2020-01-01T10:00:00.000Z"), random.upTo(4000))
  // Half of the rules start on a day that some months, or some years, do not have.
  if (random.isTrue()) start.setUTCFullYear(2024, random.pick([0, 1, 9]), 29)
  if (random.isTrue(0.2)) start.setUTCMonth(random.pick([0, 6, 11]), 31)
  const unit = random.pick(["day", "week", "month", "year"] as const)
  const weekdays = ([1, 2, 3, 4, 5, 6, 7] as const).filter(
    (weekday) => weekday % 7 === start.getUTCDay() || random.isTrue(0.4),
  )
  const repeat: Repeat = {
    from: dayOf(start),
    // Changes the names, and no date on screen.
    shift: random.upTo(20) - 10,
    every: random.isTrue(0.8) ? 1 + random.upTo(4) : 1 + random.upTo(98),
    unit,
    weekdays:
      unit === "week" && weekdays.length > 1 && random.isTrue(0.7)
        ? weekdays
        : null,
    until: random.isTrue() ? dayOf(after(start, random.upTo(3000))) : null,
    zone: "UTC",
  }
  const standard = {
    freq: FREQUENCIES[unit],
    dtstart: start,
    interval: repeat.every,
    // 0 is Monday.
    byweekday: repeat.weekdays?.map((weekday) => weekday - 1) ?? null,
  }
  return {
    repeat,
    event: {
      id: "event",
      time: { startsAt: start, endsAt: new Date(start.getTime() + HOUR_MS) },
      repeat,
    },
    standard,
    rule: new RRule({
      ...standard,
      until: repeat.until ? new Date(`${repeat.until}T10:00:00.000Z`) : null,
    }),
    start,
  }
}

// The other package counts from the first date, which takes seconds on a busy computer.
const PATIENT = { timeout: 60_000 }

describe(`${RULES} rules give the dates of the rrule package`, PATIENT, () => {
  const random = createRandom(20_261_015)
  const drawn = Array.from({ length: RULES }, () => drawRule(random))

  it("draws rules that this version understands", () => {
    for (const { repeat } of drawn)
      expect(readRepeat(repeat, intlClock)).toBe(repeat)
  })

  it("between two moments, near the start and far from it", () => {
    let found = 0
    for (const { event, rule, start, repeat } of drawn) {
      const from = after(start, random.upTo(5000) - 500)
      const to = after(from, random.upTo(repeat.unit === "year" ? 9000 : 400))
      const dates = datesBetween(
        { events: [event], marks: [] },
        { from, to },
        intlClock,
      )
      // A date touches the range when it ends after its start: one hour before.
      const expected = rule
        .between(new Date(from.getTime() - HOUR_MS), to)
        .map((date) => date.toISOString())
      expect(
        dates.map(({ startsAt }) => startsAt.toISOString()),
        JSON.stringify({ repeat, from, to }),
      ).toEqual(expected)
      found += dates.length
    }
    expect(found).toBeGreaterThan(20_000)
  })

  it("for the next one, or the last", () => {
    for (const { event, rule, start, repeat } of drawn) {
      const now = after(start, random.upTo(4000) - 200)
      const next =
        rule.after(new Date(now.getTime() - HOUR_MS)) ?? rule.before(now, true)
      expect(
        nextDate({ events: [event], marks: [] }, now, intlClock).get("event")
          ?.startsAt,
        JSON.stringify({ repeat, now }),
      ).toEqual(next)
    }
  })

  it("for a number of times", () => {
    let refused = 0
    for (const { standard, repeat } of drawn) {
      const times = 1 + random.upTo(40)
      const last = new RRule({ ...standard, count: times }).all()[times - 1]
      const day = last ? dayOf(last) : ""
      const until = day.length === 10 && day <= "2199-12-31" ? day : null
      expect(
        untilAfterTimes(repeat, times),
        JSON.stringify({ repeat, times }),
      ).toBe(until)
      if (until === null) refused += 1
    }
    expect(refused).toBeGreaterThan(20)
  })
})
