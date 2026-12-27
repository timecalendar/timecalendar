import { formatInTimeZone } from "date-fns-tz"

import {
  addDaysInZone,
  type AppLocale,
  capitalized,
  dayKey,
  formatDayAs,
  startOfDayInZone,
} from "@/features/calendar/data"

// Home's compact day labels, on the display zone's calendar. They follow the
// platform's short date style: "Fri 11 Dec" / "ven. 11 déc.".

/** "Fri 11 Dec" / "ven. 11 déc." — compact date label. */
export function formatHomeDate(
  day: Date,
  locale: AppLocale,
  zone: string,
): string {
  return formatDayAs(day, "EEE d MMM", locale, zone)
}

/** "Friday, 11 December" / "Vendredi 11 décembre" — Home's natural date line. */
export function formatHomeFullDate(
  day: Date,
  locale: AppLocale,
  zone: string,
): string {
  const pattern = locale === "fr" ? "EEEE d MMMM" : "EEEE, d MMMM"
  return capitalized(formatDayAs(day, pattern, locale, zone), locale)
}

export type HomeGreetingPhase = "morning" | "afternoon" | "evening"

/** Time-of-day greeting phase in the display zone, for a warm arrival without accounts. */
export function homeGreetingPhase(now: Date, zone: string): HomeGreetingPhase {
  const hour = Number(formatDayAs(now, "H", "en", zone))
  if (hour >= 5 && hour < 12) return "morning"
  if (hour >= 12 && hour < 18) return "afternoon"
  return "evening"
}

// A weekday alone names a day unambiguously for the six days after today.
const WEEKDAY_ONLY_DAYS = 7

/**
 * The next active day as a title starts: "Monday" within the coming week,
 * "Monday 21 Dec" once the weekday alone could mean this week's.
 */
export function formatHomeDayName(
  day: Date,
  now: Date,
  locale: AppLocale,
  zone: string,
): string {
  const weekLater = addDaysInZone(
    startOfDayInZone(now, zone),
    WEEKDAY_ONLY_DAYS,
    zone,
  )
  const pattern =
    dayKey(day, zone) < dayKey(weekLater, zone) ? "EEEE" : "EEEE d MMM"
  return capitalized(formatDayAs(day, pattern, locale, zone), locale)
}

const DAYS_PER_WEEK = 7
const MS_PER_DAY = 86_400_000

// The civil day as a whole-day count, so two days subtract without DST drift.
function civilDayNumber(day: Date, zone: string): number {
  return Date.parse(`${dayKey(day, zone)}T00:00:00Z`) / MS_PER_DAY
}

/** Whether `day` is the day right after `now`'s. */
export function isTomorrow(day: Date, now: Date, zone: string): boolean {
  return civilDayNumber(day, zone) - civilDayNumber(now, zone) === 1
}

/**
 * Whether `day` falls in a later Monday-to-Sunday week than `now`: Friday
 * looking at Monday reads "next week", the way a student's term runs.
 */
export function isInLaterWeek(day: Date, now: Date, zone: string): boolean {
  // ISO weekday: Monday 1 … Sunday 7.
  const weekday = Number(formatDayAs(now, "i", "en", zone))
  const daysLeftInWeek = DAYS_PER_WEEK - weekday
  return civilDayNumber(day, zone) - civilDayNumber(now, zone) > daysLeftInWeek
}

/** "Monday 14 Dec" / "Lundi 14 déc." — a listed day's heading. */
export function formatHomeDayHeading(
  day: Date,
  locale: AppLocale,
  zone: string,
): string {
  return capitalized(formatDayAs(day, "EEEE d MMM", locale, zone), locale)
}

const MINUTES_PER_HOUR = 60

/** A free gap's length as both languages write it: "2 h", "1 h 45", "1 h 05". */
export function formatGapDuration(totalMinutes: number): string {
  const hours = Math.floor(totalMinutes / MINUTES_PER_HOUR)
  const minutes = totalMinutes % MINUTES_PER_HOUR
  return minutes === 0
    ? `${hours} h`
    : `${hours} h ${String(minutes).padStart(2, "0")}`
}

/** A compact day badge's two lines: "Mon" over "14" / "lun." over "14". */
export function formatHomeDayParts(
  day: Date,
  locale: AppLocale,
  zone: string,
): { weekday: string; dayOfMonth: string } {
  return {
    weekday: formatDayAs(day, "EEE", locale, zone),
    dayOfMonth: formatInTimeZone(day, zone, "d"),
  }
}

/**
 * When the shown events were last refreshed: the time alone on the same
 * display day as `now`, else the short date.
 */
export function formatUpdatedAt(
  updatedAt: Date,
  now: Date,
  locale: AppLocale,
  zone: string,
  formatTime: (date: Date) => string,
): { sameDay: boolean; text: string } {
  const sameDay = dayKey(updatedAt, zone) === dayKey(now, zone)
  return {
    sameDay,
    text: sameDay
      ? formatTime(updatedAt)
      : formatDayAs(updatedAt, "d MMM", locale, zone),
  }
}
