import { isUsableId } from "modules/sync/kinds/clean-text"
import { only, type FieldCheck } from "modules/sync/kinds/field-checks"

// The server takes what `readRepeat` of `client-core/src/events/repeat.ts` reads, and a
// zone that it does not know. It computes no date. What it takes by mistake would be shown
// as one date by every device, and what it refuses by mistake would lose its rule.

const DAY_MS = 24 * 60 * 60 * 1000

/** The days whose year has four digits. */
const FIRST_DAY = Date.parse("1000-01-01") / DAY_MS
const LAST_DAY = Date.parse("9999-12-31") / DAY_MS

const LAST_UNTIL = "2199-12-31"
const MOST_EVERY = 99
const LONGEST_ZONE = 64

const DAY = /^[1-9]\d{3}-\d\d-\d\d$/u
const UNITS: readonly unknown[] = ["day", "week", "month", "year"]
const ZONE = /^[A-Z][A-Za-z0-9_+-]*(?:\/[A-Z][A-Za-z0-9_+-]*)*$/u

/** Days since 1970, null for what is not a day: JavaScript reads 30 February as March. */
function readDay(value: unknown): number | null {
  if (typeof value !== "string" || !DAY.test(value)) return null
  const time = Date.parse(`${value}T00:00:00Z`)
  return !Number.isNaN(time) &&
    new Date(time).toISOString().slice(0, 10) === value
    ? time / DAY_MS
    : null
}

/** 1 is Monday, 7 is Sunday. */
const weekdayOf = (day: number): number =>
  new Date(day * DAY_MS).getUTCDay() || 7

const isIntegerIn = (value: unknown, least: number, most: number): boolean =>
  Number.isInteger(value) && Number(value) >= least && Number(value) <= most

/** The parts by name, null when one is missing or when there is another one. */
function readParts<Name extends string>(
  value: unknown,
  names: readonly Name[],
): Record<Name, unknown> | null {
  if (typeof value !== "object" || value === null) return null
  const own = Object.keys(value)
  return own.length === names.length &&
    names.every((name) => own.includes(name))
    ? (value as Record<Name, unknown>)
    : null
}

const isSortedWeek = (days: readonly unknown[]): boolean =>
  days.length >= 2 &&
  // `every` alone passes over a hole.
  [...days].every(
    (day, rank) =>
      isIntegerIn(day, 1, 7) &&
      (rank === 0 || Number(day) > Number(days[rank - 1])),
  )

function isRepeat(value: unknown): boolean {
  const parts = readParts(value, [
    "from",
    "shift",
    "every",
    "unit",
    "weekdays",
    "until",
    "zone",
  ])
  if (!parts) return false
  const { shift, every, unit, weekdays, zone } = parts
  const from = readDay(parts.from)
  const until = readDay(parts.until === null ? LAST_UNTIL : parts.until)
  if (from === null || until === null || !Number.isSafeInteger(shift))
    return false
  const moved = Number(shift)
  return (
    isIntegerIn(every, 1, MOST_EVERY) &&
    UNITS.includes(unit) &&
    until <= Date.parse(LAST_UNTIL) / DAY_MS &&
    typeof zone === "string" &&
    zone.length <= LONGEST_ZONE &&
    ZONE.test(zone) &&
    // The first day is one of its days.
    (parts.until === null || from <= until) &&
    (weekdays === null ||
      (unit === "week" &&
        Array.isArray(weekdays) &&
        isSortedWeek(weekdays) &&
        weekdays.includes(weekdayOf(from)))) &&
    // Each date is named by the day of the rule less `shift`, which is a day too.
    from - moved >= FIRST_DAY &&
    Math.max(from, until) - moved <= LAST_DAY
  )
}

/** The rule of an event, whole: a part that the server does not know is a newer rule. */
export const repeat: FieldCheck = only(isRepeat)

/** The name of a date. The series may be deleted, or not be there yet. */
export const dateOfSeries: FieldCheck = only((value) => {
  const parts = readParts(value, ["event", "day"])
  return (
    parts !== null && isUsableId(parts.event) && readDay(parts.day) !== null
  )
})
