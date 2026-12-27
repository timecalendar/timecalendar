import {
  type Day,
  DEFAULT_REPEAT_TIMES,
  defaultRepeatEnd,
  presetOf,
  presetsOn,
  type RepeatEnd,
  type RepeatForm,
  type RepeatPreset,
} from "@timecalendar/client-core/events"
import type { TFunction } from "i18next"

import {
  type AppLocale,
  dateInText,
  formatPartOfDay,
  formatShortDay,
  formatWholeDay,
  inOnePiece,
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
        date: inOnePiece(formatWholeDay(first, locale, zone)),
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

export const END_KINDS = [
  "never",
  "date",
  "times",
] as const satisfies readonly RepeatEnd["by"][]

/** What a kind of end proposes. The one that is picked already keeps what it has. */
export function endOfKind(
  kind: RepeatEnd["by"],
  { end, start }: Pick<RepeatForm, "end" | "start">,
): RepeatEnd {
  if (kind === end.by) return end
  if (kind === "date") return { by: "date", day: defaultRepeatEnd(start) }
  if (kind === "times") return { by: "times", times: DEFAULT_REPEAT_TIMES }
  return { by: "never" }
}

/** A day at noon in UTC, to write it with a formatter of dates. */
const noonOf = (day: Day) => new Date(`${day}T12:00:00Z`)

/** A day of an end, on the button that changes it: "ven. 15 janv. 2027". */
export const shortEndDay = (day: Day, { locale }: Reader): string =>
  formatShortDay(noonOf(day), locale, "UTC")

/** What the line of the end says on Android: "Jamais", the date or "Après 10 fois". */
export function endLineText(end: RepeatEnd, { t, locale }: Reader): string {
  if (end.by === "times")
    return t("personalEvents.repeat.end.afterCount", { count: end.times })
  return end.by === "date" && end.day !== null
    ? formatWholeDay(noonOf(end.day), locale, "UTC")
    : t("personalEvents.repeat.end.never")
}

/** What the end gives. The last date is `strong`, and closes its line. */
export interface EndNote {
  text: string
  strong?: string | undefined
  /** It keeps the form from being saved. */
  isError: boolean
}

export const plainEndNote = ({ text, strong = "" }: EndNote): string =>
  text + strong

/**
 * Under the end: how many events it gives and the last one, or what is wrong with it.
 * `formatDay` writes the last date, whose month is short on an iPhone.
 */
export function endNote(
  { end, dates, error }: RepeatForm,
  { t, locale, zone }: Reader,
  formatDay = formatWholeDay,
): EndNote | null {
  // "noDates" is said under "Répéter".
  if (error !== null && error !== "noDates")
    return { text: t(`personalEvents.repeat.end.${error}`), isError: true }
  if (!dates || end.by === "never") return null
  const events = t("personalEvents.scope.events", { count: dates.count })
  if (end.by === "date" && dates.isLastOnEnd)
    return { text: events, isError: false }
  const last = t("personalEvents.repeat.end.last")
  return {
    text: end.by === "date" ? `${events} · ${last}` : last,
    strong: inOnePiece(formatDay(dates.last, locale, zone)),
    isError: false,
  }
}

/** Why the form cannot be saved with this repetition. */
export function repeatProblem(form: RepeatForm, reader: Reader): string | null {
  const notes = repeatNotes(form, reader)
  if (notes.isError) return notes.texts.join(" ")
  const note = endNote(form, reader)
  return note?.isError ? plainEndNote(note) : null
}
