import {
  type Day,
  type Repeat,
  type RepeatPreset,
  summaryOfRepeat,
} from "@timecalendar/client-core/events"
import type { TFunction } from "i18next"
import {
  listOf,
  localeOf,
  partOfDay,
  summaryText,
  weekdayName,
} from "./repeatWords"

// The words of a repetition that only the form has. The dates are those of the browser's
// clock, like the ones of the timetable.

export type RepeatTranslate = TFunction<"repeat">

/** "Jeu. 1er octobre" has its "er" in French, which the browser leaves out. */
const written = (
  date: Date,
  language: string,
  options: Intl.DateTimeFormatOptions,
) => {
  const locale = localeOf(language)
  const text = new Intl.DateTimeFormat(locale, options).format(date)
  return locale === "fr-FR" ? text.replace(/(^|\s)1(?=\s)/, "$11er") : text
}

/** "jeu. 17 décembre 2026" or "Thu, Dec 17, 2026". */
export const wholeDate = (date: Date, language: string) =>
  written(date, language, {
    weekday: "short",
    day: "numeric",
    month: language.startsWith("en") ? "short" : "long",
    year: "numeric",
  })

/** A date in the middle of a text: no line ends between "lun. 26" and "oct.". */
const inOnePiece = (date: string) => date.replaceAll(" ", "\u00a0")

/** "18 déc. 2026" or "Dec 18, 2026". */
export const dateOfYear = (date: Date, language: string) =>
  inOnePiece(
    written(date, language, {
      day: "numeric",
      month: "short",
      year: "numeric",
    }),
  )

const nearDate = (date: Date, language: string, year?: "numeric") =>
  written(date, language, {
    weekday: "short",
    day: "numeric",
    month: "short",
    ...(year && { year }),
  }).replaceAll(",", "")

/** "jeu. 15 oct." or "Thu Oct 15", beside a name. */
export const shortDate = (date: Date, language: string) =>
  nearDate(date, language)

/**
 * "jeu. 15 oct., lun. 26 oct.", or "jeu. 31 déc. 2026, jeu. 7 janv. 2027": each says its
 * year when they are not all in the same one.
 */
export function listedDates(dates: readonly Date[], language: string): string {
  const years = new Set(dates.map((date) => date.getFullYear()))
  const year = years.size > 1 ? "numeric" : undefined
  return dates
    .map((date) => inOnePiece(nearDate(date, language, year)))
    .join(", ")
}

/** What a choice of the menu means from this day on: "jeudi", "le 15" or "15 octobre". */
export function meaningOf(
  t: RepeatTranslate,
  language: string,
  preset: RepeatPreset,
  day: Day,
): string | null {
  const date = Number(day.slice(-2))
  switch (preset) {
    case "week":
    case "twoWeeks":
      return partOfDay(day, language, { weekday: "long" })
    case "month":
      return t("ofMonth", { date })
    case "year":
      return t("ofYear", {
        date,
        month: partOfDay(day, language, { month: "long" }),
      })
    default:
      return null
  }
}

/** The rule on the line of the form, where several days are short: "lun. et jeu.". */
export function lineText(
  t: RepeatTranslate,
  calendar: TFunction<"calendar">,
  language: string,
  rule: Repeat,
): string {
  const summary = summaryOfRepeat(rule)
  if (summary.sentence !== "weekdays")
    return summaryText(calendar, language, rule)
  const names = summary.weekdays.map((weekday) =>
    weekdayName(weekday, language, "short"),
  )
  return t("weekdays", {
    every: summary.every,
    weekdays: listOf(names, language),
  })
}
