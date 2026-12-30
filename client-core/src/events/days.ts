// Days of the calendar, without an hour or a time zone. A day is a text for the rest
// of the app, and a number of days since 1970 here, so that a rule is arithmetic.

/** "2026-10-15". */
export type Day = string

/** 1 is Monday, 7 is Sunday. */
export type Weekday = 1 | 2 | 3 | 4 | 5 | 6 | 7

export const DAY_MS = 24 * 60 * 60 * 1000

const isDigit = (code: number): boolean => code >= 48 && code <= 57

function daysInMonth(year: number, month: number): number {
  if (month === 2)
    return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0 ? 29 : 28
  if (month === 4 || month === 6 || month === 9 || month === 11) return 30
  return 31
}

/** Days since 1970-01-01 for a real Gregorian calendar date with year >= 100. */
function civilToDays(year: number, month: number, date: number): number {
  const y = month <= 2 ? year - 1 : year
  const era = (y / 400) | 0
  const yoe = y - era * 400
  const doy = (((153 * (month + (month > 2 ? -3 : 9)) + 2) / 5) | 0) + date - 1
  const doe = yoe * 365 + (yoe >> 2) - ((yoe / 100) | 0) + doy
  return era * 146097 + doe - 719468
}

export function numberOfDay(day: Day): number {
  if (
    day.length === 10 &&
    day.charCodeAt(4) === 45 &&
    day.charCodeAt(7) === 45
  ) {
    const y0 = day.charCodeAt(0)
    const y1 = day.charCodeAt(1)
    const y2 = day.charCodeAt(2)
    const y3 = day.charCodeAt(3)
    const m0 = day.charCodeAt(5)
    const m1 = day.charCodeAt(6)
    const d0 = day.charCodeAt(8)
    const d1 = day.charCodeAt(9)
    if (
      isDigit(y0) &&
      isDigit(y1) &&
      isDigit(y2) &&
      isDigit(y3) &&
      isDigit(m0) &&
      isDigit(m1) &&
      isDigit(d0) &&
      isDigit(d1)
    ) {
      const year =
        (y0 - 48) * 1000 + (y1 - 48) * 100 + (y2 - 48) * 10 + (y3 - 48)
      const month = (m0 - 48) * 10 + (m1 - 48)
      const date = (d0 - 48) * 10 + (d1 - 48)
      if (
        year >= 100 &&
        month >= 1 &&
        month <= 12 &&
        date >= 1 &&
        (date <= 28 || date <= daysInMonth(year, month))
      )
        return civilToDays(year, month, date)
      return Date.UTC(year, month - 1, date) / DAY_MS
    }
  }
  const [year = 0, month = 0, date = 0] = day.split("-").map(Number)
  return Date.UTC(year, month - 1, date) / DAY_MS
}

const texts = new Map<number, Day>()
const MOST_TEXTS = 4096

/** Kept, because writing a date is slow, and a calendar shows the same days often. */
export function dayOfNumber(number: number): Day {
  let day = texts.get(number)
  if (day === undefined) {
    day = new Date(number * DAY_MS).toISOString().slice(0, 10)
    if (texts.size >= MOST_TEXTS) {
      const oldest = texts.keys().next()
      if (!oldest.done) texts.delete(oldest.value)
    }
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
