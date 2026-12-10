import { dayKey, dayKeyToDate, shiftDayKey } from "./day-key"

export type FirstWeekday = 0 | 1 | 2 | 3 | 4 | 5 | 6
export type WeekDirection = -1 | 1

export type WeekColumn = {
  date: Date
  key: string
  weekday: FirstWeekday
  isWeekend: boolean
}

function weekdayForDayKey(key: string): FirstWeekday {
  const [year, month, day] = key.split("-").map(Number) as [
    number,
    number,
    number,
  ]
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay() as FirstWeekday
}

function startOfWeekKey(
  date: Date,
  zone: string,
  firstWeekday: FirstWeekday,
): string {
  const key = dayKey(date, zone)
  const daysSinceFirstWeekday = (weekdayForDayKey(key) - firstWeekday + 7) % 7
  return shiftDayKey(key, -daysSinceFirstWeekday)
}

// Week starts are computed on civil day KEYS and only then mapped to an instant
// with dayKeyToDate, so a week starting on a midnight-DST-gap day (Santiago)
// begins at that day's real first instant, and no device-zone rule leaks in.
export function startOfWeekInZone(
  date: Date,
  zone: string,
  firstWeekday: FirstWeekday,
): Date {
  return dayKeyToDate(startOfWeekKey(date, zone, firstWeekday), zone)
}

export function shiftWeekInZone(
  date: Date,
  direction: WeekDirection,
  zone: string,
  firstWeekday: FirstWeekday,
): Date {
  return dayKeyToDate(
    shiftDayKey(startOfWeekKey(date, zone, firstWeekday), direction * 7),
    zone,
  )
}

export function weekColumns(
  anchor: Date,
  zone: string,
  firstWeekday: FirstWeekday,
  showWeekends: boolean,
): WeekColumn[] {
  const start = startOfWeekInZone(anchor, zone, firstWeekday)
  const startKey = dayKey(start, zone)
  return Array.from({ length: 7 }, (_, index): WeekColumn => {
    const key = shiftDayKey(startKey, index)
    const weekday = weekdayForDayKey(key)
    return {
      date: index === 0 ? start : dayKeyToDate(key, zone),
      key,
      weekday,
      isWeekend: weekday === 0 || weekday === 6,
    }
  }).filter(({ isWeekend }) => showWeekends || !isWeekend)
}
