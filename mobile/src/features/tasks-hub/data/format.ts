import { formatInTimeZone } from "date-fns-tz"
import { enUS, fr } from "date-fns/locale"

import {
  type AppLocale,
  type CalendarEvent,
  dayKey,
  formatClockTime,
} from "@/features/calendar/data"

import type { Countdown } from "./selectors"

// Display-only labels for the hub rows. Strings that need translation come
// back as i18n keys + params; only dates and times are formatted here.

const LOCALES = { fr, en: enUS } as const

/** "Lun 14" / "Mon 14" — the compact day of an event's start. */
export function formatShortDay(
  event: Pick<CalendarEvent, "allDay" | "startsAt">,
  locale: AppLocale,
  zone: string,
): string {
  // All-day events are floating dates stored at UTC midnight.
  const label = formatInTimeZone(
    event.startsAt,
    event.allDay ? "UTC" : zone,
    "EEE d",
    { locale: LOCALES[locale] },
  ).replace(".", "")
  return label.charAt(0).toUpperCase() + label.slice(1)
}

export type CountdownLabel =
  | { key: "tasksHub.countdown.today" }
  | { key: "tasksHub.countdown.tomorrow" }
  | { key: "tasksHub.countdown.days"; count: number }

export function countdownLabel(countdown: Countdown): CountdownLabel {
  if (countdown.kind === "today") return { key: "tasksHub.countdown.today" }
  if (countdown.kind === "tomorrow") {
    return { key: "tasksHub.countdown.tomorrow" }
  }
  return { key: "tasksHub.countdown.days", count: countdown.days }
}

export interface WhenParts {
  /** The day, omitted when the event is today. */
  day: string | undefined
  /** The start time, omitted for an all-day event. */
  time: string | undefined
}

export function eventWhen(
  event: Pick<CalendarEvent, "allDay" | "startsAt">,
  now: Date,
  locale: AppLocale,
  zone: string,
  uses24HourClock: boolean | null,
): WhenParts {
  const isToday = event.allDay
    ? formatInTimeZone(event.startsAt, "UTC", "yyyy-MM-dd") ===
      dayKey(now, zone)
    : dayKey(event.startsAt, zone) === dayKey(now, zone)
  return {
    day: isToday ? undefined : formatShortDay(event, locale, zone),
    time: event.allDay
      ? undefined
      : formatClockTime(event.startsAt, locale, zone, uses24HourClock),
  }
}

/** Joins the present parts with commas: "Exam, Thu 17, 08:30, Hall C". */
export function joinParts(parts: readonly (string | undefined)[]): string {
  return parts
    .filter((part): part is string => part !== undefined && part.length > 0)
    .join(", ")
}
