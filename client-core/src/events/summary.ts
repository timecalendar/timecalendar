import { numberOfDay, type Weekday, weekdayOf } from "./days"
import type { Repeat } from "./repeat"

/**
 * What the sentence of a rule says, which each app writes in its languages. `every` is
 * 1 for "every week", and has other words from 2 on. The end is apart, in `until`.
 */
export type RepeatSummary =
  | { sentence: "days"; every: number }
  /** "Every Thursday". */
  | { sentence: "weekday"; every: number; weekday: Weekday }
  | { sentence: "weekdays"; every: number; weekdays: readonly Weekday[] }
  | { sentence: "mondayToFriday"; every: number }
  /** "Every month on the 15th". */
  | { sentence: "months"; every: number; date: number }
  /** "Every year on October 15": `month` is 1 for January. */
  | { sentence: "years"; every: number; month: number; date: number }

export function summaryOfRepeat({
  from,
  every,
  unit,
  weekdays,
}: Repeat): RepeatSummary {
  const [, month = 0, date = 0] = from.split("-").map(Number)
  if (unit === "day") return { sentence: "days", every }
  if (unit === "month") return { sentence: "months", every, date }
  if (unit === "year") return { sentence: "years", every, month, date }
  if (weekdays === null)
    return { sentence: "weekday", every, weekday: weekdayOf(numberOfDay(from)) }
  return weekdays.join() === "1,2,3,4,5"
    ? { sentence: "mondayToFriday", every }
    : { sentence: "weekdays", every, weekdays }
}
