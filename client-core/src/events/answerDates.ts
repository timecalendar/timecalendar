import { byStart, dateOn, datesOf, isOver } from "./dates"
import type { Series, ShownDate } from "./families"
import { openForEdit } from "./leavingPart"
import { numberOf, type Opened } from "./openDate"
import type { SeriesAnswer, SeriesEditInput, SeriesEvent } from "./seriesEdit"

// The dates that an answer is about: the question counts them, and says which they are.

type Dates = ShownDate<SeriesEvent>[]

const isEndless = ({ repeat, last }: Series<SeriesEvent>) =>
  repeat.until === null && last === Number.POSITIVE_INFINITY

/** In no order. A series without an end stops at the first date that starts after `until`. */
function datesAbout(
  opened: Opened,
  answer: SeriesAnswer,
  until?: Date,
): { dates: Dates; isWhole: boolean } {
  if (!opened.series) {
    const { event } = opened
    return { dates: [{ event, day: null, ...event.time }], isWhole: true }
  }
  const { series, day, own } = opened
  if (answer === "this") {
    const date = own
      ? { event: own, day, ...own.time }
      : dateOn(series, numberOf(series, day))
    return { dates: [date], isWhole: true }
  }
  const isAll = answer === "all"
  const dates: Dates = series.changed.filter(
    (date) => date.day !== null && (isAll || date.day >= day),
  )
  const isWhole = !isEndless(series)
  if (!isWhole && !until) return { dates, isWhole }
  const from = isAll ? Number.NEGATIVE_INFINITY : numberOf(series, day)
  for (const date of datesOf(series, from, Number.POSITIVE_INFINITY)) {
    dates.push(date)
    if (!isWhole && until && date.startsAt > until) break
  }
  return { dates, isWhole }
}

/** How many dates an answer is about. Null without an end. */
export function countDates(
  opened: Opened,
  answer: SeriesAnswer,
): number | null {
  const { dates, isWhole } = datesAbout(opened, answer)
  return isWhole ? dates.length : null
}

/** What a question says under an answer. */
export type AnswerDates = {
  first: ShownDate<SeriesEvent>
  /** Null without an end. */
  last: ShownDate<SeriesEvent> | null
  /** How many are over. */
  past: number
}

/**
 * The first and the last date on screen that an answer of `questionOfSeriesEdit` is about,
 * and how many of its `dates` are over at `now`. Ask with the same content as the question.
 * Null when the date that is open shows no more.
 */
export function datesOfAnswer(
  { now, ...input }: SeriesEditInput & { now: Date },
  answer: SeriesAnswer,
): AnswerDates | null {
  const found = openForEdit(input)
  if (!found) return null
  const { dates, isWhole } = datesAbout(found.found.opened, answer, now)
  const [first, ...others] = dates.sort(byStart)
  if (!first) return null
  return {
    first,
    last: isWhole ? (others.at(-1) ?? first) : null,
    past: dates.filter((date) => isOver(date, now)).length,
  }
}
