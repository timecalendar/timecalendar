import { formatInTimeZone } from "date-fns-tz"
import { enUS, fr } from "date-fns/locale"

import { type AppLocale, dayKey, utcDayKey } from "@/features/calendar/data"

// The relative date a result row shows: "Today" / "Tomorrow" / "Yesterday" as
// localization keys, any other day as a short weekday + day number ("Mon 14",
// "lun. 14"), plus the year when it is not the current one. Returns a key or
// a formatted value, never a translated string (golden path: pure logic stays
// locale-catalog-free).

export type DayLabel =
  | { kind: "today" | "tomorrow" | "yesterday" }
  | { kind: "date"; text: string }

const LOCALES = { fr, en: enUS } as const

function shiftKey(key: string, days: number): string {
  const [year, month, day] = key.split("-").map(Number)
  const shifted = new Date(Date.UTC(year ?? 1970, (month ?? 1) - 1, day ?? 1))
  shifted.setUTCDate(shifted.getUTCDate() + days)
  return shifted.toISOString().slice(0, 10)
}

export function dayLabel(
  start: Date,
  allDay: boolean,
  now: Date,
  locale: AppLocale,
  zone: string,
): DayLabel {
  // A date-only event is a floating civil day: its UTC-midnight start IS the
  // day, whatever the display zone.
  const eventKey = allDay ? utcDayKey(start) : dayKey(start, zone)
  const todayKey = dayKey(now, zone)
  if (eventKey === todayKey) return { kind: "today" }
  if (eventKey === shiftKey(todayKey, 1)) return { kind: "tomorrow" }
  if (eventKey === shiftKey(todayKey, -1)) return { kind: "yesterday" }
  const sameYear = eventKey.slice(0, 4) === todayKey.slice(0, 4)
  const pattern = sameYear ? "EEE d" : "EEE d MMM yyyy"
  const text = formatInTimeZone(start, allDay ? "UTC" : zone, pattern, {
    locale: LOCALES[locale],
  })
  return { kind: "date", text: text.charAt(0).toUpperCase() + text.slice(1) }
}
