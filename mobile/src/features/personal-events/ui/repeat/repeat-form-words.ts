import {
  type Day,
  presetOf,
  presetsOn,
  type RepeatForm,
  type RepeatPreset,
} from "@timecalendar/client-core/events"
import type { TFunction } from "i18next"

import {
  type AppLocale,
  dateInText,
  formatPartOfDay,
  formatWholeDay,
  rankInMonth,
  repeatText,
} from "@/features/calendar/data"

// The words of "Répéter" that only the form has, the same as on the website.

/** Who reads, and the zone of the days on the screen. */
export interface Reader {
  t: TFunction
  locale: AppLocale
  zone: string
}

/** "custom" is picked for a rule that no other line has. */
export type RepeatOptionValue = "never" | "custom" | RepeatPreset

export interface RepeatOption {
  value: Exclude<RepeatOptionValue, "custom">
  label: string
  /** What it means for this event: "jeudi", "le 15". */
  meaning: string | undefined
}

const labelOf = (preset: RepeatPreset, { t }: Reader): string => {
  switch (preset) {
    case "workdays":
      return t("personalEvents.repeat.mondayToFriday")
    case "twoWeeks":
      return t("personalEvents.repeat.weeks", { every: 2 })
    default:
      return t(`personalEvents.repeat.${preset}`)
  }
}

function meaningOf(
  preset: RepeatPreset,
  day: Day,
  { t, locale }: Reader,
): string | undefined {
  const date = Number(day.slice(-2))
  switch (preset) {
    case "week":
    case "twoWeeks":
      return formatPartOfDay(day, "EEEE", locale)
    case "month":
      return t("personalEvents.repeat.ofMonth", {
        date: rankInMonth(date, locale),
      })
    case "year":
      return t("personalEvents.repeat.ofYear", {
        date: dateInText(date, locale),
        month: formatPartOfDay(day, "MMMM", locale),
      })
    default:
      return undefined
  }
}

/** The choices of "Répéter" on this day, and the one that the event has. */
export function repeatOptions(
  { choice, day }: RepeatForm,
  reader: Reader,
): { options: RepeatOption[]; picked: RepeatOptionValue } {
  return {
    options: [
      {
        value: "never",
        label: reader.t("personalEvents.repeat.never"),
        meaning: undefined,
      },
      ...presetsOn(day).map((value) => ({
        value,
        label: labelOf(value, reader),
        meaning: meaningOf(value, day, reader),
      })),
    ],
    picked: choice ? (presetOf(choice, day) ?? "custom") : "never",
  }
}

/** What the line says: "Tous les jeudis", without the end, which has its own line. */
export function repeatLineText(
  { choice, day, rule }: RepeatForm,
  reader: Reader,
): string {
  const { t, locale } = reader
  if (!choice) return t("personalEvents.repeat.never")
  if (rule)
    return repeatText(
      t,
      locale,
      { ...rule, until: null },
      {
        hasShortDays: true,
      },
    )
  const preset = presetOf(choice, day)
  return preset ? labelOf(preset, reader) : t("personalEvents.repeat.custom")
}

/** What to know about the picked repetition, under its line. */
export interface RepeatNotes {
  texts: readonly string[]
  /** It keeps the form from being saved. */
  isError: boolean
}

export function repeatNotes(
  { first, skips, stops, error }: RepeatForm,
  { t, locale, zone }: Reader,
): RepeatNotes {
  if (error === "noDates")
    return { texts: [t("personalEvents.repeat.noDates")], isError: true }
  const texts: string[] = []
  if (first)
    texts.push(
      t("personalEvents.repeat.first", {
        date: formatWholeDay(first, locale, zone),
      }),
    )
  if (skips)
    texts.push(
      skips.unit === "month"
        ? t("personalEvents.repeat.skipsMonths", {
            date: rankInMonth(skips.date, locale),
          })
        : t("personalEvents.repeat.skipsYears"),
    )
  if (stops)
    texts.push(
      stops.hasDatesThatStay
        ? t("personalEvents.repeat.stopsExcept")
        : t("personalEvents.repeat.stops"),
    )
  return { texts, isError: false }
}
