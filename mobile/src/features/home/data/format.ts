import { formatInTimeZone } from "date-fns-tz"
import { enUS, fr } from "date-fns/locale"

import {
  type AppLocale,
  type CalendarEvent,
  dayKey,
} from "@/features/calendar/data"

// Home's compact day labels, on the display zone's calendar. They follow the
// platform's short date style: "Fri 11 Dec" / "ven. 11 déc.".

const LOCALES = { fr, en: enUS } as const

function format(day: Date, zone: string, pattern: string, locale: AppLocale) {
  return formatInTimeZone(day, zone, pattern, { locale: LOCALES[locale] })
}

/** "Fri 11 Dec" / "ven. 11 déc." — the Home title. */
export function formatHomeDate(
  day: Date,
  locale: AppLocale,
  zone: string,
): string {
  return format(day, zone, "EEE d MMM", locale)
}

/** The two lines of a day in the agenda's time column: "Mon" over "14 Dec". */
export function formatHomeDayParts(
  day: Date,
  locale: AppLocale,
  zone: string,
): { weekday: string; date: string } {
  return {
    weekday: format(day, zone, "EEE", locale),
    date: format(day, zone, "d MMM", locale),
  }
}

/**
 * The day an event starts, as "Tue 15 Dec". An all-day event is a floating
 * date stored at UTC midnight, so it reads off its UTC day in every zone.
 */
export function formatEventStartDay(
  event: Pick<CalendarEvent, "allDay" | "startsAt">,
  locale: AppLocale,
  zone: string,
): string {
  return formatHomeDate(event.startsAt, locale, event.allDay ? "UTC" : zone)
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
