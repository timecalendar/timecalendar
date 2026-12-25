// Days of the calendar, without an hour or a time zone. A day is a text for the rest
// of the app, and a number of days since 1970 here, so that a rule is arithmetic.

/** "2026-10-15". */
export type Day = string

/** 1 is Monday, 7 is Sunday. */
export type Weekday = 1 | 2 | 3 | 4 | 5 | 6 | 7

export const DAY_MS = 24 * 60 * 60 * 1000

export function numberOfDay(day: Day): number {
  const [year = 0, month = 0, date = 0] = day.split("-").map(Number)
  return Date.UTC(year, month - 1, date) / DAY_MS
}

const texts = new Map<number, Day>()
const MOST_TEXTS = 1024

/** Kept, because writing a date is slow, and a calendar shows the same days often. */
export function dayOfNumber(number: number): Day {
  let day = texts.get(number)
  if (day === undefined) {
    day = new Date(number * DAY_MS).toISOString().slice(0, 10)
    if (texts.size === MOST_TEXTS) texts.clear()
    texts.set(number, day)
  }
  return day
}

/** Refuses 30 February, that `Date` reads as 2 March. */
export const isDay = (value: unknown): value is Day =>
  typeof value === "string" &&
  /^[1-9]\d{3}-\d\d-\d\d$/u.test(value) &&
  dayOfNumber(numberOfDay(value)) === value

/** 1 January 1970 was a Thursday. */
export const weekdayOf = (number: number): Weekday =>
  (((((number + 3) % 7) + 7) % 7) + 1) as Weekday

/** Months since January 1970. */
export function monthOf(number: number): number {
  const date = new Date(number * DAY_MS)
  return (date.getUTCFullYear() - 1970) * 12 + date.getUTCMonth()
}

export const dayOfMonth = (number: number): number =>
  new Date(number * DAY_MS).getUTCDate()

/** Null for a day that this month does not have, such as the 31st. */
export function dayInMonth(month: number, date: number): number | null {
  const number = Date.UTC(1970, month, date) / DAY_MS
  return monthOf(number) === month ? number : null
}
