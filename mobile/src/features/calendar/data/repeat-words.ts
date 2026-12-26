import {
  type Repeat,
  summaryOfRepeat,
  type Weekday,
} from "@timecalendar/client-core/events"
import type { TFunction } from "i18next"

import { type AppLocale, formatPartOfDay } from "./format"

// The rule of an event in words, the same as on the website.

/** 1 January 2024 is a Monday. */
const weekdayName = (
  weekday: Weekday,
  locale: AppLocale,
  part: "EEEE" | "EEE",
) => formatPartOfDay(`2024-01-0${weekday}`, part, locale)

/** "1er" in French, "1st", "22nd" or "15th" in English. */
export function rankInMonth(date: number, locale: AppLocale): string {
  if (locale === "fr") return date === 1 ? "1er" : String(date)
  const isTeen = date > 10 && date < 14
  const ending = isTeen ? undefined : { 1: "st", 2: "nd", 3: "rd" }[date % 10]
  return `${date}${ending ?? "th"}`
}

/** "Oct 15" has no rank in English, and "1er octobre" has one in French. */
export const dateInText = (date: number, locale: AppLocale) =>
  locale === "fr" ? rankInMonth(date, locale) : String(date)

function joinDays(t: TFunction, names: readonly string[]): string {
  const [first = "", second = ""] = names
  if (names.length < 2) return first
  if (names.length === 2)
    return t("personalEvents.repeat.twoDays", { first, second })
  return t("personalEvents.repeat.manyDays", {
    days: names.slice(0, -1).join(", "),
    last: names.at(-1),
  })
}

/** "Tous les jeudis", without the end. */
function summaryText(
  t: TFunction,
  locale: AppLocale,
  rule: Repeat,
  hasShortDays: boolean,
): string {
  const summary = summaryOfRepeat(rule)
  const { every } = summary
  const isEach = every === 1
  const weeks = isEach
    ? t("personalEvents.repeat.week")
    : t("personalEvents.repeat.weeks", { every })
  switch (summary.sentence) {
    case "days":
      return isEach
        ? t("personalEvents.repeat.day")
        : t("personalEvents.repeat.days", { every })
    case "weekday": {
      const weekday = weekdayName(summary.weekday, locale, "EEEE")
      if (isEach) return t("personalEvents.repeat.weekday", { weekday })
      const days = t("personalEvents.repeat.dayInList", { weekday })
      return t("personalEvents.repeat.onDays", { summary: weeks, days })
    }
    case "weekdays": {
      if (hasShortDays) {
        const names = summary.weekdays.map((weekday) =>
          weekdayName(weekday, locale, "EEE"),
        )
        return `${weeks}, ${joinDays(t, names)}`
      }
      const names = summary.weekdays.map((weekday) =>
        t("personalEvents.repeat.dayInList", {
          weekday: weekdayName(weekday, locale, "EEEE"),
        }),
      )
      const days = joinDays(t, names)
      return t("personalEvents.repeat.onDays", { summary: weeks, days })
    }
    case "mondayToFriday":
      return isEach
        ? t("personalEvents.repeat.mondayToFriday")
        : t("personalEvents.repeat.weeksMondayToFriday", { summary: weeks })
    case "months":
      return t("personalEvents.repeat.onDate", {
        summary: isEach
          ? t("personalEvents.repeat.month")
          : t("personalEvents.repeat.months", { every }),
        date: rankInMonth(summary.date, locale),
      })
    case "years":
      return t("personalEvents.repeat.onDayOfYear", {
        summary: isEach
          ? t("personalEvents.repeat.year")
          : t("personalEvents.repeat.years", { every }),
        date: dateInText(summary.date, locale),
        month: formatPartOfDay(rule.from, "MMMM", locale),
      })
  }
}

/**
 * "Tous les jeudis, jusqu’au 17 déc. 2026". `hasShortDays` is for the lists: "Toutes les
 * 2 semaines, lun. et jeu.". A rule that this version cannot read says so.
 */
export function repeatText(
  t: TFunction,
  locale: AppLocale,
  rule: Repeat | null,
  { hasShortDays = false }: { hasShortDays?: boolean } = {},
): string {
  if (rule === null) return t("personalEvents.repeat.unknown")
  const summary = summaryText(t, locale, rule, hasShortDays)
  if (rule.until === null) return summary
  const [year = "", , date] = rule.until.split("-")
  return t("personalEvents.repeat.until", {
    summary,
    date: dateInText(Number(date), locale),
    month: formatPartOfDay(rule.until, "MMM", locale),
    year,
  })
}
