import { type AppLocale, formatClockTime } from "@/features/calendar/data"

// Pure display helpers shared by the settings screen, the lead chooser and the
// opt-in card.

/**
 * A wall-clock hour:minute in the device's 12/24-hour convention ("20:30" /
 * "8:30 PM"). The value is zone-less, so it is formatted as a UTC instant.
 */
export function formatBriefingTime(
  hour: number,
  minute: number,
  locale: AppLocale,
  uses24HourClock: boolean | null,
): string {
  return formatClockTime(
    new Date(Date.UTC(2000, 0, 1, hour, minute)),
    locale,
    "UTC",
    uses24HourClock,
  )
}

/** A device-local Date carrying the briefing time, for the native picker. */
export function briefingTimeAsDate(hour: number, minute: number): Date {
  const date = new Date(2000, 0, 1)
  date.setHours(hour, minute, 0, 0)
  return date
}
