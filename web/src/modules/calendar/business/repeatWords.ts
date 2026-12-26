import {
  type Repeat,
  summaryOfRepeat,
  type Weekday,
} from "@timecalendar/client-core/events"
import type { TFunction } from "i18next"

type Translate = TFunction<"calendar">

export const localeOf = (language: string) =>
  language.startsWith("en") ? "en-US" : "fr-FR"

/** A part of a day of a rule, such as its month. */
export const partOfDay = (
  day: string,
  language: string,
  options: Intl.DateTimeFormatOptions,
) =>
  new Intl.DateTimeFormat(localeOf(language), {
    ...options,
    timeZone: "UTC",
  }).format(new Date(`${day}T12:00:00Z`))

/** 1 January 2024 is a Monday. */
export const weekdayName = (
  weekday: Weekday,
  language: string,
  length: "long" | "short" = "long",
) => partOfDay(`2024-01-0${weekday}`, language, { weekday: length })

export const listOf = (names: readonly string[], language: string) =>
  new Intl.ListFormat(localeOf(language), { type: "conjunction" }).format(names)

/** "Tous les jeudis", without the end. */
export function summaryText(
  t: Translate,
  language: string,
  rule: Repeat,
): string {
  const summary = summaryOfRepeat(rule)
  const { every } = summary
  switch (summary.sentence) {
    case "days":
      return t("personalEvents.repeat.days", { every })
    case "weekday": {
      const weekday = weekdayName(summary.weekday, language)
      return t("personalEvents.repeat.weekday", { every, weekday })
    }
    case "weekdays": {
      const names = summary.weekdays.map((weekday) =>
        t("personalEvents.repeat.onWeekday", {
          weekday: weekdayName(weekday, language),
        }),
      )
      const weekdays = listOf(names, language)
      return t("personalEvents.repeat.weekdays", { every, weekdays })
    }
    case "mondayToFriday":
      return t("personalEvents.repeat.mondayToFriday", { every })
    case "months":
      return t("personalEvents.repeat.months", { every, date: summary.date })
    case "years": {
      const { date } = summary
      const month = partOfDay(rule.from, language, { month: "long" })
      return t("personalEvents.repeat.years", { every, date, month })
    }
  }
}

/**
 * The rule of an event in words, with its end: "Tous les jeudis, jusqu’au 17 décembre
 * 2026". `isShort` writes the short month, for a phone.
 */
export function repeatText(
  t: Translate,
  language: string,
  rule: Repeat | null,
  { isShort = false }: { isShort?: boolean } = {},
): string {
  if (!rule) return t("personalEvents.repeat.unknown")
  const summary = summaryText(t, language, rule)
  if (rule.until === null) return summary
  const month = partOfDay(rule.until, language, {
    month: isShort ? "short" : "long",
  })
  const [year = "", , date] = rule.until.split("-")
  return t("personalEvents.repeat.until", {
    summary,
    date: Number(date),
    month,
    year,
  })
}
