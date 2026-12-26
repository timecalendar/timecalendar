import {
  readTriedRepeat,
  type RepeatDraft,
  type RepeatValues,
  type Weekday,
} from "@timecalendar/client-core/events"

import {
  capitalized,
  formatListedDay,
  formatNarrowWeekday,
  formatPartOfDay,
  inOnePiece,
  repeatText,
} from "@/features/calendar/data"

import { type Reader, repeatNotes } from "./repeat-form-words"
import type { FormRepeat } from "./use-form-repeat"

// The words of the page "Personnaliser".

export type RepeatUnit = RepeatDraft["unit"]

const UNITS = ["day", "week", "month", "year"] as const

/** "semaines" after a number, or "Semaines" alone, where it is the name of a choice. */
export const unitOptions = ({ t }: Reader, every: number) =>
  UNITS.map((value) => ({
    value,
    label: t(`personalEvents.repeat.page.units.${value}`, { count: every }),
  }))

export const unitNames = (reader: Reader) =>
  unitOptions(reader, 2).map(({ value, label }) => ({
    value,
    label: capitalized(label, reader.locale),
  }))

/** "2 semaines". */
export const intervalText = (
  { every, unit }: Pick<RepeatDraft, "every" | "unit">,
  { t }: Reader,
): string =>
  t("personalEvents.repeat.page.intervalValue", {
    every,
    unit: t(`personalEvents.repeat.page.units.${unit}`, { count: every }),
  })

const WEEKDAYS = [1, 2, 3, 4, 5, 6, 7] as const satisfies readonly Weekday[]

/** Monday first, as in every calendar of the app. */
export const weekdaysOf = ({ locale }: Reader) =>
  WEEKDAYS.map((day) => {
    // 1 January 2024 is a Monday.
    const date = `2024-01-0${day}`
    return {
      day,
      letter: formatNarrowWeekday(new Date(`${date}T12:00:00Z`), locale, "UTC"),
      name: capitalized(formatPartOfDay(date, "EEEE", locale), locale),
    }
  })

/** What the rule of the page says and gives. */
export interface CustomRepeatSummary {
  /** "Toutes les 2 semaines, le lundi et le jeudi". */
  rule: string
  /** "Prochaines dates : jeu. 15 oct., lun. 26 oct., jeu. 29 oct.". */
  next: string | null
  /** "Les mois sans 31 sont ignorés." */
  skips: string | null
  /** There is no date at all. */
  error: string | null
}

export function customRepeatSummary(
  read: FormRepeat["read"],
  picked: RepeatValues,
  reader: Reader,
): CustomRepeatSummary {
  const { t, locale, zone } = reader
  const form = readTriedRepeat(read, picked)
  const { rule, next, error } = form
  // The same sentence as in the form, without the two that are about the other dates.
  const [note = null] = repeatNotes(
    { ...form, first: null, stops: null },
    reader,
  ).texts
  return {
    rule: rule ? repeatText(t, locale, rule) : "",
    next:
      next.length > 0
        ? t("personalEvents.repeat.page.next", {
            count: next.length,
            dates: next
              .map((date) => inOnePiece(formatListedDay(date, locale, zone)))
              .join(", "),
          })
        : null,
    skips: error === "noDates" ? null : note,
    error: error === "noDates" ? note : null,
  }
}
