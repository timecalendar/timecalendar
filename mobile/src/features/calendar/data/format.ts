// The locale-aware, display-ONLY date/time formatting seam. Pure + 90%-gated.
// Display only: no parsing, no rrule/recurrence, no Temporal. Locale comes from
// the app i18n locale (i18next.language) mapped to a date-fns/locale object — a
// NEW app locale needs an entry in `LOCALES` below.
//
// Every formatter takes the effective DISPLAY ZONE explicitly (timezone design
// D3/D4): instants are re-projected with date-fns-tz's `formatInTimeZone` using
// the same format strings and locale objects, so a Paris schedule reads in
// Paris time from any device zone. All-day events are the exception — they are
// FLOATING dates (stored as UTC midnight) and format off their UTC day proxy,
// never the zone.

import { formatInTimeZone } from "date-fns-tz"
import { enUS } from "date-fns/locale/en-US"
import { fr } from "date-fns/locale/fr"

import { createDateTimeFormatCache } from "./intl-cache"

export type AppLocale = "fr" | "en"

const LOCALES = {
  fr,
  en: enUS,
} as const

const INTL_LOCALES: Record<AppLocale, string> = { fr: "fr-FR", en: "en-US" }
// Bounded: the zone is a user preference, so a session that browses many zones
// must not grow the formatter set without limit.
const HOUR_12_FORMATTERS = createDateTimeFormatCache(16)
const HOUR_24_FORMATTERS = createDateTimeFormatCache(16)
const SHORT_WEEKDAY_FORMATTERS = createDateTimeFormatCache(16)
const DAY_NUMBER_FORMATTERS = createDateTimeFormatCache(16)
const NARROW_WEEKDAY_FORMATTERS = createDateTimeFormatCache(16)
const MONTH_YEAR_FORMATTERS = createDateTimeFormatCache(16)

function hour12Formatter(
  locale: AppLocale,
  zone: string,
  includesMinutes: boolean,
): Intl.DateTimeFormat {
  return HOUR_12_FORMATTERS.get(
    `${locale}:${zone}:${includesMinutes}`,
    INTL_LOCALES[locale],
    {
      hour: "numeric",
      ...(includesMinutes ? { minute: "2-digit" as const } : {}),
      hourCycle: "h12",
      timeZone: zone,
    },
  )
}

function hour24Formatter(zone: string): Intl.DateTimeFormat {
  return HOUR_24_FORMATTERS.get(zone, "en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: zone,
  })
}

function shortWeekdayFormatter(
  locale: AppLocale,
  zone: string,
): Intl.DateTimeFormat {
  return SHORT_WEEKDAY_FORMATTERS.get(
    `${locale}:${zone}`,
    INTL_LOCALES[locale],
    {
      weekday: "short",
      timeZone: zone,
    },
  )
}

function dayNumberFormatter(zone: string): Intl.DateTimeFormat {
  return DAY_NUMBER_FORMATTERS.get(zone, "en-US", {
    day: "numeric",
    timeZone: zone,
  })
}

function narrowWeekdayFormatter(
  locale: AppLocale,
  zone: string,
): Intl.DateTimeFormat {
  return NARROW_WEEKDAY_FORMATTERS.get(
    `${locale}:${zone}`,
    INTL_LOCALES[locale],
    {
      weekday: "narrow",
      timeZone: zone,
    },
  )
}

function monthYearFormatter(
  locale: AppLocale,
  zone: string,
): Intl.DateTimeFormat {
  return MONTH_YEAR_FORMATTERS.get(`${locale}:${zone}`, INTL_LOCALES[locale], {
    month: "long",
    year: "numeric",
    timeZone: zone,
  })
}

// Map the i18next language tag (e.g. "fr", "fr-FR", "en-US") to the app locale —
// FR for any `fr*`, EN otherwise (mirroring the EN-fallback detect-locale rule).
// The single source for every screen that needs a date-fns-friendly locale.
export function resolveLocale(language: string): AppLocale {
  return language.startsWith("fr") ? "fr" : "en"
}

/** A label that opens a line: "lundi" reads "Lundi" there. */
export function capitalized(text: string, locale: AppLocale): string {
  return text.charAt(0).toLocaleUpperCase(locale) + text.slice(1)
}

/** The first of a month is "1er" in French, which date-fns only writes alone. */
export const withRank = (text: string, locale: AppLocale): string =>
  locale === "fr"
    ? text.replace(/(^|\s)1(?=\s|$)/gu, (_, before: string) => `${before}1er`)
    : text

/**
 * A day as a date-fns pattern writes it, in the zone. Every date that a student reads goes
 * through here, or the first of a month loses its rank. A number alone in a grid does not.
 */
export const formatDayAs = (
  day: Date | string,
  pattern: string,
  locale: AppLocale,
  zone: string,
): string =>
  withRank(
    formatInTimeZone(day, zone, pattern, { locale: LOCALES[locale] }),
    locale,
  )

/** Formats a normalized 0–23 hour start from an explicit device preference. */
export function formatHourStartLabel(
  hour: number,
  locale: AppLocale,
  uses24HourClock: boolean | null,
): string {
  if (!Number.isInteger(hour) || hour < 0 || hour > 23) {
    throw new RangeError("hour must be an integer from 0 through 23")
  }
  if (uses24HourClock !== false) return `${String(hour).padStart(2, "0")}:00`
  return hour12Formatter(locale, "UTC", false).format(
    new Date(Date.UTC(2020, 0, 1, hour)),
  )
}

// The day header's two parts (Flutter `fullDayToShortDay` + `day.day`): the short
// weekday abbreviation UPPERCASED ("LUN." / "MON") + the day-of-month number.
// Uses two separate `.format()` calls instead of a combined `formatToParts()`
// because Hermes on Apple platforms (`PlatformIntlApple.mm`) splits `"lun. 15"`
// at the period and drops the `"day"` part.
export function formatDayHeaderParts(
  day: Date,
  locale: AppLocale,
  zone: string,
): { weekday: string; dayOfMonth: string } {
  return {
    weekday: shortWeekdayFormatter(locale, zone).format(day).toUpperCase(),
    dayOfMonth: dayNumberFormatter(zone).format(day),
  }
}

export function formatNarrowWeekday(
  day: Date,
  locale: AppLocale,
  zone: string,
): string {
  return narrowWeekdayFormatter(locale, zone).format(day).toUpperCase()
}

/** 24-hour wall-clock time ("HH:mm") via cached Intl.DateTimeFormat. */
export function format24HourTime(date: Date, zone: string): string {
  return hour24Formatter(zone).format(date)
}

// An event's time range "HH:mm – HH:mm" (24-hour, zero-padded). 24-hour is the
// French-first default and reads cleanly in EN too (R-3 — the platform/brand
// reference, not the Flutter `jm` AM/PM). A device that explicitly prefers the
// 12-hour clock (`uses24HourClock === false`) gets the same convention as the
// grid's hour gutter and the current-time chip.
export function formatTimeRange(
  start: Date,
  end: Date,
  locale: AppLocale,
  zone: string,
  uses24HourClock: boolean | null = null,
): string {
  const formatter =
    uses24HourClock === false
      ? hour12Formatter(locale, zone, true)
      : hour24Formatter(zone)
  return `${formatter.format(start)} – ${formatter.format(end)}`
}

export function formatTime(
  date: Date,
  _locale: AppLocale,
  zone: string,
): string {
  return hour24Formatter(zone).format(date)
}

/**
 * A wall-clock instant in the SAME convention as the grid's hour labels — the
 * display zone, the app locale, and the device's 12/24-hour preference — so the
 * timeline's current-time chip reads like the gutter it sits in.
 */
export function formatClockTime(
  date: Date,
  locale: AppLocale,
  zone: string,
  uses24HourClock: boolean | null,
): string {
  if (uses24HourClock !== false) return formatTime(date, locale, zone)
  return hour12Formatter(locale, zone, true).format(date)
}

// The event-details title block's full date + time range (Flutter
// `eventDateTimeText`, but 24-hour per R-3). A TIMED event (`allDay === false`)
// shows same-day "<full date>, HH:mm – HH:mm" or, cross-day,
// both full date-times "<full date> HH:mm – <full date> HH:mm" — same-day judged on
// the DISPLAY zone's calendar days. An ALL-DAY event shows the date(s) with NO
// time — one full date, or a "<date> – <date>" range for a multi-day all-day
// event — keyed off the UTC day (`endsAt` is the EXCLUSIVE end, so the last
// covered day is `endsAt − 1ms`). A device on the 12-hour clock
// (`uses24HourClock === false`) gets 12-hour times in both shapes.
// Display only, locale-aware over `date-fns`.
export function formatEventDateRange(
  start: Date,
  end: Date,
  locale: AppLocale,
  allDay: boolean,
  zone: string,
  uses24HourClock: boolean | null = null,
): string {
  if (allDay) {
    // An all-day event is a floating date, stored as UTC midnight: it never shifts with
    // the zone. Mirrors the grid's `utcDayKey`.
    const firstDay = formatDayAs(start, "PPPP", locale, "UTC")
    // `max(start, end − 1ms)` mirrors the grid mapper's guard so a degenerate
    // zero-duration all-day event (end === start) formats as the single date, not a
    // backwards "day-before – day" range.
    const lastDay = formatDayAs(
      new Date(Math.max(start.getTime(), end.getTime() - 1)),
      "PPPP",
      locale,
      "UTC",
    )
    return firstDay === lastDay ? firstDay : `${firstDay} – ${lastDay}`
  }
  const sameDay =
    formatInTimeZone(start, zone, "yyyy-MM-dd") ===
    formatInTimeZone(end, zone, "yyyy-MM-dd")
  if (sameDay) {
    return `${formatDayAs(start, "PPPP", locale, zone)}, ${formatTimeRange(start, end, locale, zone, uses24HourClock)}`
  }
  return `${formatDayAs(start, "PPPP", locale, zone)} ${formatClockTime(start, locale, zone, uses24HourClock)} – ${formatDayAs(end, "PPPP", locale, zone)} ${formatClockTime(end, locale, zone, uses24HourClock)}`
}

// The "updated" footer's full date + time for `exportedAt` (Flutter
// `fullDateTimeText`): "<full date> at HH:mm" ("<date> à HH:mm" in French), or
// "h:mm a" on a device set to the 12-hour clock (`uses24HourClock === false`).
// Display only, locale-aware.
const AT = { en: "at", fr: "à" } as const satisfies Record<AppLocale, string>

export function formatFullDateTime(
  date: Date,
  locale: AppLocale,
  zone: string,
  uses24HourClock: boolean | null = null,
): string {
  return `${formatDayAs(date, "PPPP", locale, zone)} ${AT[locale]} ${formatClockTime(date, locale, zone, uses24HourClock)}`
}

// The home today header's full localized date (Flutter `fullDayText`): the full
// weekday + day + month + year ("Monday, June 15th, 2026" / "lundi 15 juin 2026").
export function formatFullDay(
  day: Date,
  locale: AppLocale,
  zone: string,
): string {
  return formatDayAs(day, "PPPP", locale, zone)
}

const SHORT_DAYS = {
  fr: "EEE d MMM yyyy",
  en: "EEE, MMM d, yyyy",
} as const satisfies Record<AppLocale, string>

/** A day of any year inside a line: "jeu. 1er oct. 2026" / "Thu, Oct 1, 2026". */
export function formatShortDay(
  day: Date,
  locale: AppLocale,
  zone: string,
): string {
  return formatDayAs(day, SHORT_DAYS[locale], locale, zone)
}

/** A date in the middle of a text: no line ends between "jeu. 29" and "oct.". */
export const inOnePiece = (date: string) => date.replaceAll(" ", "\u00a0")

const WHOLE_DAYS = {
  fr: "EEE d MMMM yyyy",
  en: "EEE, MMM d, yyyy",
} as const satisfies Record<AppLocale, string>

/** A day inside a sentence: "jeu. 1er octobre 2026" / "Thu, Oct 1, 2026". */
export function formatWholeDay(
  day: Date,
  locale: AppLocale,
  zone: string,
): string {
  return formatDayAs(day, WHOLE_DAYS[locale], locale, zone)
}

const LISTED_DAYS = {
  fr: "EEE d MMM",
  en: "EEE MMM d",
} as const satisfies Record<AppLocale, string>

/**
 * Days in a list with commas: "jeu. 1er oct., lun. 5 oct." / "Thu Oct 1, Mon Oct 5". Each has
 * its year when they are not all in the same one: "jeu. 31 déc. 2026, jeu. 7 janv. 2027".
 * A line ends between two of them, never inside one.
 */
export function formatListedDays(
  days: readonly Date[],
  locale: AppLocale,
  zone: string,
): string {
  const yearOf = (day: Date) => formatDayAs(day, "yyyy", locale, zone)
  const isOneYear = new Set(days.map(yearOf)).size < 2
  const pattern = LISTED_DAYS[locale] + (isOneYear ? "" : " yyyy")
  return days
    .map((day) => inOnePiece(formatDayAs(day, pattern, locale, zone)))
    .join(", ")
}

export function formatDayMonth(
  day: Date,
  locale: AppLocale,
  zone: string,
): string {
  return formatDayAs(day, "EEEE d MMMM", locale, zone)
}

const DAYS_OF_YEAR = {
  fr: "d MMM yyyy",
  en: "MMM d, yyyy",
} as const satisfies Record<AppLocale, string>

/** A day without its name: "18 déc. 2026" / "Dec 18, 2026". */
export function formatDayOfYear(
  day: Date,
  locale: AppLocale,
  zone: string,
): string {
  return formatDayAs(day, DAYS_OF_YEAR[locale], locale, zone)
}

/** The name of a month or a weekday, from a civil day ("2026-10-15") that has it. */
export function formatPartOfDay(
  day: string,
  part: "EEEE" | "EEE" | "MMMM" | "MMM",
  locale: AppLocale,
): string {
  return formatInTimeZone(`${day}T12:00:00Z`, "UTC", part, {
    locale: LOCALES[locale],
  })
}

// The calendar nav-bar title's month + year — the orientation the day/week/agenda
// views all share ("July 2026" / "juillet 2026"). Standalone month name (`LLLL`)
// so it reads naturally as a heading. Display only, locale-aware.
export function formatMonthYear(
  day: Date,
  locale: AppLocale,
  zone: string,
): string {
  return monthYearFormatter(locale, zone).format(day)
}

export function formatCompactMonthYear(
  day: Date,
  locale: AppLocale,
  zone: string,
): string {
  return formatInTimeZone(day, zone, "LLL yyyy", { locale: LOCALES[locale] })
}

// A compact date + time ("15 juin 08:30" / "15 Jun 08:30", or "15 Jun 8:30 AM"
// on a 12-hour device) for dense rows — the personal-events list and the
// Android date-time field echo.
export function formatShortDateTime(
  date: Date,
  locale: AppLocale,
  zone: string,
  uses24HourClock: boolean | null,
): string {
  const day = formatDayAs(date, "d MMM", locale, zone)
  return `${day} ${formatClockTime(date, locale, zone, uses24HourClock)}`
}
