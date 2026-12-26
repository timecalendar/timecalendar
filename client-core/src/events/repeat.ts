import {
  type Day,
  dayInMonth,
  dayOfMonth,
  dayOfNumber,
  isDay,
  monthOf,
  numberOfDay,
  type Weekday,
  weekdayOf,
} from "./days"

// The rule of an event that repeats. One event is stored with its rule, and its days
// are computed each time they are shown.

export type Repeat = {
  /** The day of the first date. */
  readonly from: Day
  /** How many days the student moved the series. 0 at first. */
  readonly shift: number
  /** 1 for every week, 2 for every other week. */
  readonly every: number
  readonly unit: "day" | "week" | "month" | "year"
  /** Sorted, for weeks only, and only with two days or more. */
  readonly weekdays: readonly Weekday[] | null
  /** The last day it may happen on, included. Null: it never ends. */
  readonly until: Day | null
  /** The place whose clock it follows, "Europe/Paris". */
  readonly zone: string
}

/**
 * The name of a date, which never changes. `event` is the first series, also once it
 * was cut in two or deleted, and `day` is the day that the rule gives, less `shift`.
 */
export type DateOf = { readonly event: string; readonly day: Day }

export const REPEAT_LIMITS = {
  every: 99,
  times: 365,
  until: "2199-12-31",
  zone: 64,
} as const

const UNITS: readonly unknown[] = ["day", "week", "month", "year"]

/** The days whose year has four digits. */
const FIRST_DAY = numberOfDay("1000-01-01")
const LAST_DAY = numberOfDay("9999-12-31")

const isIntegerIn = (value: unknown, least: number, most: number) =>
  Number.isInteger(value) && Number(value) >= least && Number(value) <= most

const isWeekdays = (value: unknown): boolean =>
  Array.isArray(value) &&
  value.length >= 2 &&
  // `every` alone passes over a hole.
  Array.from<unknown>(value).every(
    (day, rank) =>
      isIntegerIn(day, 1, 7) && (rank === 0 || Number(day) > value[rank - 1]),
  )

/**
 * The name of a place, with its capitals. An engine also takes "+02:00" and
 * "europe/paris", which another one refuses: a device would then show one date where
 * the others show a series.
 */
const ZONE = /^[A-Z][A-Za-z0-9_+-]*(?:\/[A-Z][A-Za-z0-9_+-]*)*$/u

/** What each part of a rule may be. A part that is missing here is a newer one. */
const PARTS: { readonly [K in keyof Repeat]: (value: unknown) => boolean } = {
  from: isDay,
  shift: Number.isSafeInteger,
  every: (value) => isIntegerIn(value, 1, REPEAT_LIMITS.every),
  unit: (value) => UNITS.includes(value),
  weekdays: (value) => value === null || isWeekdays(value),
  until: (value) =>
    value === null || (isDay(value) && value <= REPEAT_LIMITS.until),
  zone: (value) =>
    typeof value === "string" &&
    value.length <= REPEAT_LIMITS.zone &&
    ZONE.test(value),
}

/**
 * The rule of an event as it is stored, or null when this version does not understand
 * it, or when `clock` does not know its zone: the event then shows its first date alone,
 * and cannot be changed. A newer version may add a part to the rule, and leaving it out
 * would show wrong days, so one unknown part is enough to give up.
 */
export function readRepeat(
  value: unknown,
  clock: (zone: string) => object | null,
): Repeat | null {
  if (typeof value !== "object" || value === null) return null
  const names = Object.keys(PARTS) as (keyof Repeat)[]
  if (
    Object.keys(value).length !== names.length ||
    !names.every(
      (name) =>
        Object.hasOwn(value, name) &&
        PARTS[name]((value as Partial<Repeat>)[name]),
    )
  )
    return null
  const repeat = value as Repeat
  const from = numberOfDay(repeat.from)
  const until = numberOfDay(repeat.until ?? REPEAT_LIMITS.until)
  const isWhole =
    (repeat.unit === "week" || repeat.weekdays === null) &&
    // The first day is always one of its days.
    daysOfRule(repeat, from, from).next().done === false &&
    // Its dates have names that are days too, each its own.
    from - repeat.shift >= FIRST_DAY &&
    Math.max(from, until) - repeat.shift <= LAST_DAY
  return isWhole && clock(repeat.zone) ? repeat : null
}

/**
 * The days, weeks, months or years that a rule takes, counted from the first one,
 * which has the number 0: `turnOf` gives the last one that starts by a day.
 */
function turnsOf({ from, every, unit, weekdays }: Repeat): {
  turnOf: (day: number) => number
  daysOf: (turn: number) => number[]
} {
  const start = numberOfDay(from)
  if (unit === "day")
    return {
      turnOf: (day) => Math.floor((day - start) / every),
      daysOf: (turn) => [start + turn * every],
    }
  if (unit === "week") {
    const sunday = start - weekdayOf(start)
    const length = 7 * every
    const days = weekdays ?? [weekdayOf(start)]
    return {
      turnOf: (day) => Math.floor((day - sunday - 1) / length),
      daysOf: (turn) => days.map((weekday) => sunday + turn * length + weekday),
    }
  }
  const month = monthOf(start)
  const length = unit === "year" ? 12 * every : every
  return {
    turnOf: (day) => Math.floor((monthOf(day) - month) / length),
    daysOf(turn) {
      const day = dayInMonth(month + turn * length, dayOfMonth(start))
      return day === null ? [] : [day]
    },
  }
}

/** Without an end, a rule goes on while its days and their names have four digits. */
export const lastDayOf = ({ until, shift }: Repeat) =>
  until ? numberOfDay(until) : LAST_DAY + Math.min(shift, 0)

/**
 * The days of a rule between two days, both included, in order or from the last one.
 * It starts at the first one asked and never counts from the beginning.
 */
export function* daysOfRule(
  repeat: Repeat,
  first: number,
  last: number,
  order: "forwards" | "backwards" = "forwards",
): Generator<number, void> {
  const start = Math.max(first, numberOfDay(repeat.from))
  const end = Math.min(last, lastDayOf(repeat))
  if (!(start <= end)) return
  const { turnOf, daysOf } = turnsOf(repeat)
  const [low, high] = [turnOf(start), turnOf(end)]
  for (let passed = 0; passed <= high - low; passed += 1) {
    const days = daysOf(order === "forwards" ? low + passed : high - passed)
    if (order === "backwards") days.reverse()
    for (const day of days) if (day >= start && day <= end) yield day
  }
}

/**
 * The last day of a rule that happens `times` times from the day `start` on: "10
 * times" is saved as the day of the tenth. Null when the rule could not be saved with
 * that end, after 2199 or without a name, or when the number is not one that can be typed.
 * `timesOn` says how often it happens on a day: never when the student deleted that date,
 * twice when two devices changed it. It then can happen once more than asked.
 */
export function untilAfterTimes(
  repeat: Repeat,
  times: number,
  start: Day = repeat.from,
  timesOn: (day: number) => number = () => 1,
  last = Number.POSITIVE_INFINITY,
): Day | null {
  if (!isIntegerIn(times, 1, REPEAT_LIMITS.times)) return null
  const days = daysOfRule(
    { ...repeat, until: null },
    numberOfDay(start),
    Math.min(last, numberOfDay(REPEAT_LIMITS.until)),
  )
  let left = times
  for (const day of days) {
    left -= timesOn(day)
    if (left <= 0) return dayOfNumber(day)
  }
  return null
}
