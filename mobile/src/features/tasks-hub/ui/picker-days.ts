import { formatInTimeZone } from "date-fns-tz"
import { enUS, fr } from "date-fns/locale"

import {
  type AppLocale,
  type CalendarEvent,
  dayKey,
  epochDayOfKey,
  utcDayKey,
} from "@/features/calendar/data"

// The quick-add class picker's view model: the upcoming classes grouped by the
// civil day they start on, so a class three weeks out is found by its day
// header instead of by scrolling a flat list. Day logic follows the hub's: the
// display zone's calendar, all-day events on their floating UTC day.

export type PickerDayLabel =
  | { kind: "today" }
  | { kind: "tomorrow" }
  | { kind: "date"; text: string }

export interface PickerDay {
  /** The civil day, `yyyy-MM-dd`. */
  key: string
  label: PickerDayLabel
  data: CalendarEvent[]
}

const LOCALES = { fr, en: enUS } as const

/** "Lun. 14 déc." / "Mon 14 Dec" for a `yyyy-MM-dd` key. */
export function formatPickerDay(key: string, locale: AppLocale): string {
  // Noon UTC of the key's day, formatted in UTC: the key's own date, always.
  const label = formatInTimeZone(
    new Date(`${key}T12:00:00.000Z`),
    "UTC",
    "EEE d MMM",
    { locale: LOCALES[locale] },
  )
  return label.charAt(0).toUpperCase() + label.slice(1)
}

/**
 * The events (already filtered and capped) grouped by start day, days in
 * order, each day's events in the input order. A class that started before
 * today and is still running is listed under Today, where the student looks
 * for it.
 */
export function groupPickerDays(
  events: readonly CalendarEvent[],
  now: Date,
  zone: string,
  locale: AppLocale,
): PickerDay[] {
  const todayKey = dayKey(now, zone)
  const today = epochDayOfKey(todayKey)
  const days = new Map<string, CalendarEvent[]>()
  for (const event of events) {
    const start = event.allDay
      ? utcDayKey(event.startsAt)
      : dayKey(event.startsAt, zone)
    const key = start < todayKey ? todayKey : start
    const day = days.get(key)
    if (day === undefined) days.set(key, [event])
    else day.push(event)
  }
  return [...days.keys()].sort().map((key) => {
    const offset = epochDayOfKey(key) - today
    const label: PickerDayLabel =
      offset === 0
        ? { kind: "today" }
        : offset === 1
          ? { kind: "tomorrow" }
          : { kind: "date", text: formatPickerDay(key, locale) }
    return { key, label, data: days.get(key) ?? [] }
  })
}
