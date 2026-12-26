import { byStart, dateOn, datesOf, isOver } from "./dates"
import type { Series, ShownDate } from "./families"
import { openForEdit } from "./leavingPart"
import { type DateOfSeries, numberOf, type Opened } from "./openDate"
import type { SeriesAnswer, SeriesEditInput, SeriesEvent } from "./seriesEdit"

// The dates that an answer is about: the question counts them, and says which they are.

type Dates = ShownDate<SeriesEvent>[]

const isEndless = ({ repeat, last }: Series<SeriesEvent>) =>
  repeat.until === null && last === Number.POSITIVE_INFINITY

/** Without an end, `dates` stops at the first one that starts after `until`. */
type SomeDates = { dates: Dates; isWhole: boolean }

function datesFrom(
  series: Series<SeriesEvent>,
  from: number,
  until: Date | undefined,
): Dates {
  if (isEndless(series) && !until) return []
  const dates: Dates = []
  for (const date of datesOf(series, from, Number.POSITIVE_INFINITY)) {
    dates.push(date)
    if (isEndless(series) && until && date.startsAt > until) break
  }
  return dates
}

/** In no order. */
function datesAbout(
  opened: Opened,
  answer: SeriesAnswer,
  until?: Date,
): SomeDates {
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
  const changed = series.changed.filter(
    (date) => date.day !== null && (isAll || date.day >= day),
  )
  const from = isAll ? Number.NEGATIVE_INFINITY : numberOf(series, day)
  const dates = [...changed, ...datesFrom(series, from, until)]
  return { dates, isWhole: !isEndless(series) }
}

/** Those that the series gives after the open one, when nothing holds them. */
function datesAfter({ series, day }: DateOfSeries, until?: Date): SomeDates {
  const isWhole = !isEndless(series)
  const from = numberOf(series, day) + 1
  return { dates: datesFrom(series, from, until), isWhole }
}

/** How many dates an answer is about. Null without an end. */
export function countDates(
  opened: Opened,
  answer: SeriesAnswer,
): number | null {
  const { dates, isWhole } = datesAbout(opened, answer)
  return isWhole ? dates.length : null
}

/**
 * How many dates "Jamais" deletes: those after the open one, without those that the student
 * changed, which stay. Null without an end.
 */
export function countDeleted(opened: DateOfSeries): number | null {
  const { dates, isWhole } = datesAfter(opened)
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
  return read(datesAbout(found.found.opened, answer, now), now)
}

/** The same for the dates that "Jamais" deletes. Null when every one that follows stays. */
export function datesDeleted({
  now,
  ...input
}: SeriesEditInput & { now: Date }): AnswerDates | null {
  const opened = openForEdit(input)?.found.opened
  return opened?.series ? read(datesAfter(opened, now), now) : null
}

function read({ dates, isWhole }: SomeDates, now: Date): AnswerDates | null {
  const [first, ...others] = dates.sort(byStart)
  if (!first) return null
  return {
    first,
    last: isWhole ? (others.at(-1) ?? first) : null,
    past: dates.filter((date) => isOver(date, now)).length,
  }
}
