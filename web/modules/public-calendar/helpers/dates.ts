// Local-time calendar arithmetic for the public timetable viewer.
//
// Every "day" is a Date at local midnight and every "week" starts on Monday.
// Days are stepped with setDate() rather than by adding 24 h so a DST change
// never shifts a day boundary.

export const MINUTES_PER_DAY = 24 * 60
export const DAYS_PER_WEEK = 7

export function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate())
}

export function addDays(date: Date, days: number): Date {
  const result = startOfDay(date)
  result.setDate(result.getDate() + days)
  return result
}

/** Monday 00:00 (local time) of the week containing `date`. */
export function startOfWeek(date: Date): Date {
  const day = startOfDay(date)
  const offsetFromMonday = (day.getDay() + 6) % 7
  return addDays(day, -offsetFromMonday)
}

export function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  )
}

/** Minutes elapsed since the local midnight of `day` (may be < 0 or > 1440). */
export function minutesFromDayStart(date: Date, day: Date): number {
  return Math.round((date.getTime() - startOfDay(day).getTime()) / 60_000)
}

/** Minutes of the day covered by `date`, 0–1439. */
export function minuteOfDay(date: Date): number {
  return date.getHours() * 60 + date.getMinutes()
}

const pad = (value: number, length = 2) => String(value).padStart(length, "0")

/** Stable `YYYY-MM-DD` key of a local day. */
export function toDayKey(date: Date): string {
  return `${pad(date.getFullYear(), 4)}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

export function fromDayKey(key: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key)
  if (!match) return null
  const date = new Date(
    Number(match[1]),
    Number(match[2]) - 1,
    Number(match[3]),
  )
  return toDayKey(date) === key ? date : null
}
