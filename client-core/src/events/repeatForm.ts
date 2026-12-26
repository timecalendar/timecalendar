import {
  type Day,
  dayInMonth,
  dayOfMonth,
  dayOfNumber,
  monthOf,
  numberOfDay,
  type Weekday,
  weekdayOf,
} from "./days"
import type { Repeat } from "./repeat"

// What the form holds of a repetition while a student types it. `readRepeatForm` makes a
// rule of it, and says what it gives.

/** What "Répéter" says, without the end. */
export type RepeatChoice = Pick<Repeat, "every" | "unit"> & {
  /** The days picked by hand, sorted. Null: the day of the start, whatever it becomes. */
  weekdays: readonly Weekday[] | null
}

export type RepeatEnd =
  | { by: "never" }
  /** Null while the field holds no whole date. */
  | { by: "date"; day: Day | null }
  /** Counted from the date that is open. */
  | { by: "times"; times: number }

/** Only what the student picked. The rest is what the event has: a new one has "Jamais". */
export type RepeatValues = {
  /** Null is "Jamais". */
  choice?: RepeatChoice | null
  end?: RepeatEnd
}

export const DEFAULT_REPEAT_TIMES = 10
const DEFAULT_REPEAT_MONTHS = 3

/** Monday to Friday, the days of an internship. */
const WORKDAYS: readonly Weekday[] = [1, 2, 3, 4, 5]

/** The choices of the menu, in its order, between "Jamais" and "Personnaliser…". */
export const REPEAT_PRESETS = {
  day: { every: 1, unit: "day", weekdays: null },
  workdays: { every: 1, unit: "week", weekdays: WORKDAYS },
  week: { every: 1, unit: "week", weekdays: null },
  twoWeeks: { every: 2, unit: "week", weekdays: null },
  month: { every: 1, unit: "month", weekdays: null },
  year: { every: 1, unit: "year", weekdays: null },
} as const satisfies Record<string, RepeatChoice>

export type RepeatPreset = keyof typeof REPEAT_PRESETS

export const isSameChoice = (a: RepeatChoice | null, b: RepeatChoice | null) =>
  a === b ||
  (a !== null &&
    b !== null &&
    a.every === b.every &&
    a.unit === b.unit &&
    a.weekdays?.join() === b.weekdays?.join())

/** "Monday to Friday" is only offered for an event that starts on one of these days. */
export const presetsOn = (day: Day): RepeatPreset[] =>
  (Object.keys(REPEAT_PRESETS) as RepeatPreset[]).filter(
    (name) =>
      name !== "workdays" || WORKDAYS.includes(weekdayOf(numberOfDay(day))),
  )

/** The line of the menu that is picked. Null when it is "Personnaliser…". */
export const presetOf = (choice: RepeatChoice, day: Day): RepeatPreset | null =>
  presetsOn(day).find((name) => isSameChoice(REPEAT_PRESETS[name], choice)) ??
  null

export const choiceOf = ({ every, unit, weekdays }: Repeat): RepeatChoice => ({
  every,
  unit,
  weekdays,
})

/** What the custom panel holds. The days stay there while another unit is tried. */
export type RepeatDraft = Pick<Repeat, "every" | "unit"> & {
  /** One day or more. */
  weekdays: readonly Weekday[]
}

/** `day` is the one of the start, which is already picked. */
export const draftOf = (
  choice: RepeatChoice | null,
  day: Day,
): RepeatDraft => ({
  every: choice?.every ?? 1,
  unit: choice?.unit ?? "week",
  weekdays: choice?.weekdays ?? [weekdayOf(numberOfDay(day))],
})

/** The day of the start alone is not one picked by hand: it goes with the start. */
export function choiceOfDraft(
  { every, unit, weekdays }: RepeatDraft,
  day: Day,
): RepeatChoice {
  const isByHand =
    unit === "week" && weekdays.join() !== `${weekdayOf(numberOfDay(day))}`
  return {
    every,
    unit,
    weekdays: isByHand ? [...weekdays].sort((a, b) => a - b) : null,
  }
}

/** The same date three months later, or the last day of a month that is too short. */
export function defaultRepeatEnd(day: Day): Day {
  const number = numberOfDay(day)
  const month = monthOf(number) + DEFAULT_REPEAT_MONTHS
  for (let date = dayOfMonth(number); ; date -= 1) {
    const end = dayInMonth(month, date)
    if (end !== null) return dayOfNumber(end)
  }
}

/** Some schools publish only the next weeks: their last class is not the end of a term. */
export const isUsefulRepeatEnd = (day: Day, lastClass: Day): boolean =>
  numberOfDay(lastClass) - numberOfDay(day) >= 28
