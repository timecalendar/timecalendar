import { formatInTimeZone } from "date-fns-tz"
import { enUS, fr } from "date-fns/locale"

import {
  addDaysInZone,
  type AppLocale,
  dayKey,
  startOfDayInZone,
} from "@/features/calendar/data"

// Home's compact day labels, on the display zone's calendar. They follow the
// platform's short date style: "Fri 11 Dec" / "ven. 11 déc.".

const LOCALES = { fr, en: enUS } as const

function format(day: Date, zone: string, pattern: string, locale: AppLocale) {
  return formatInTimeZone(day, zone, pattern, { locale: LOCALES[locale] })
}

/** "Fri 11 Dec" / "ven. 11 déc." — compact date label. */
export function formatHomeDate(
  day: Date,
  locale: AppLocale,
  zone: string,
): string {
  return format(day, zone, "EEE d MMM", locale)
}

/** "Friday, 11 December" / "Vendredi 11 décembre" — Home's natural date line. */
export function formatHomeFullDate(
  day: Date,
  locale: AppLocale,
  zone: string,
): string {
  const pattern = locale === "fr" ? "EEEE d MMMM" : "EEEE, d MMMM"
  return capitalized(format(day, zone, pattern, locale), locale)
}

export type HomeGreetingPhase = "morning" | "afternoon" | "evening"

/** Time-of-day greeting phase in the display zone, for a warm arrival without accounts. */
export function homeGreetingPhase(now: Date, zone: string): HomeGreetingPhase {
  const hour = Number(format(now, zone, "H", "en"))
  if (hour >= 5 && hour < 12) return "morning"
  if (hour >= 12 && hour < 18) return "afternoon"
  return "evening"
}

// A label that opens a line: "lundi" reads "Lundi" there.
function capitalized(text: string, locale: AppLocale): string {
  return text.charAt(0).toLocaleUpperCase(locale) + text.slice(1)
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
  return capitalized(format(day, zone, pattern, locale), locale)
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
  const weekday = Number(format(now, zone, "i", "en"))
  const daysLeftInWeek = DAYS_PER_WEEK - weekday
  return civilDayNumber(day, zone) - civilDayNumber(now, zone) > daysLeftInWeek
}

/** "Monday 14 Dec" / "Lundi 14 déc." — a listed day's heading. */
export function formatHomeDayHeading(
  day: Date,
  locale: AppLocale,
  zone: string,
): string {
  return capitalized(format(day, zone, "EEEE d MMM", locale), locale)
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
    weekday: format(day, zone, "EEE", locale),
    dayOfMonth: format(day, zone, "d", locale),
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
      : format(updatedAt, zone, "d MMM", locale),
  }
}
