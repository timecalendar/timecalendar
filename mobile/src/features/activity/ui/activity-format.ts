import { formatInTimeZone } from "date-fns-tz"
import { enUS, fr } from "date-fns/locale"

import { dayKey, shiftDayKey } from "@/features/calendar/data/day-key"
import {
  type AppLocale,
  formatClockTime,
  formatTimeRange,
} from "@/features/calendar/data/format"

const LOCALES = {
  fr,
  en: enUS,
} as const

export interface ActivitySyncTimeLabels {
  today: (time: string) => string
  yesterday: (time: string) => string
  date: (day: string, time: string) => string
}

export interface ActivityMetaDate {
  day: string
  time: string | null
}

/** True when `a` and `b` fall on the same civil date in `zone`. */
export function isSameZoneDay(a: Date, b: Date, zone: string): boolean {
  return dayKey(a, zone) === dayKey(b, zone)
}

/**
 * True when `candidate` falls on the civil day immediately before `now` in
 * `zone` (using pure calendar-day arithmetic so DST transitions never drift).
 */
export function isPreviousZoneDay(
  candidate: Date,
  now: Date,
  zone: string,
): boolean {
  return dayKey(candidate, zone) === shiftDayKey(dayKey(now, zone), -1)
}

/**
 * Compact localized weekday + day + month (`"Fri 18 Dec"` / `"ven. 18 déc."`),
 * appending the year only when `date` sits in a different calendar year from `now`.
 */
export function formatActivityDay(
  date: Date,
  locale: AppLocale,
  zone: string,
  now: Date,
): string {
  const sameYear =
    formatInTimeZone(date, zone, "yyyy") === formatInTimeZone(now, zone, "yyyy")
  const pattern = sameYear ? "EEE d MMM" : "EEE d MMM yyyy"
  return formatInTimeZone(date, zone, pattern, { locale: LOCALES[locale] })
}

/**
 * Human-friendly section sync timestamp (`"Today at 13:25"` / `"Hier à 18:10"`
 * or compact `"Fri 11 Dec at 13:25"`).
 */
export function formatActivitySyncTime(
  date: Date,
  locale: AppLocale,
  zone: string,
  uses24HourClock: boolean | null,
  now: Date,
  labels: ActivitySyncTimeLabels,
): string {
  const clock = formatClockTime(date, locale, zone, uses24HourClock)
  if (isSameZoneDay(date, now, zone)) return labels.today(clock)
  if (isPreviousZoneDay(date, now, zone)) return labels.yesterday(clock)
  return labels.date(formatActivityDay(date, locale, zone, now), clock)
}

/**
 * Compact date+time range for Activity diffs and accessibility strings
 * (`"Fri 18 Dec, 10:00 – 12:00"` for same-day, `"Tue 15 Dec 22:00 – Wed 16 Dec 01:00"`
 * across midnight).
 */
export function formatActivityRange(
  start: Date,
  end: Date,
  locale: AppLocale,
  zone: string,
  uses24HourClock: boolean | null,
  now: Date,
): string {
  if (isSameZoneDay(start, end, zone)) {
    return `${formatActivityDay(start, locale, zone, now)}, ${formatTimeRange(start, end, locale, zone, uses24HourClock)}`
  }
  return `${formatActivityDay(start, locale, zone, now)} ${formatClockTime(start, locale, zone, uses24HourClock)} – ${formatActivityDay(end, locale, zone, now)} ${formatClockTime(end, locale, zone, uses24HourClock)}`
}

/**
 * Splits a timed range into its visual day chip and optional time-range chip
 * so the row can render date and time cleanly without median dots.
 */
export function formatActivityMetaDate(
  start: Date,
  end: Date,
  locale: AppLocale,
  zone: string,
  uses24HourClock: boolean | null,
  now: Date,
): ActivityMetaDate {
  if (isSameZoneDay(start, end, zone)) {
    return {
      day: formatActivityDay(start, locale, zone, now),
      time: formatTimeRange(start, end, locale, zone, uses24HourClock),
    }
  }
  return {
    day: formatActivityRange(start, end, locale, zone, uses24HourClock, now),
    time: null,
  }
}
