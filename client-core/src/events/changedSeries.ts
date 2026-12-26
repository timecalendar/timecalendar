import { datesOf } from "./dates"
import { dayOfNumber, numberOfDay } from "./days"
import { gives, nameOf, readDateOf, type Series } from "./families"
import { untilAfter, withChangedDates } from "./leftDates"
import { type DateOfSeries, hasBefore } from "./openDate"
import { readRepeat } from "./repeat"
import type { SeriesEdit, SeriesEvent } from "./seriesEdit"
import {
  moveRule,
  readChange,
  type TypedChange,
  withParts,
} from "./typedChange"
import { openWallClock, type ZoneClock } from "./zones"

// What each answer to an edit leaves of a series.

/** With the series that each answer leaves. Null when that answer cannot be given. */
export type SeriesChange = TypedChange & {
  isRuleChanged: boolean
  following: Series<SeriesEvent> | null
  all: Series<SeriesEvent> | null
}

/** Whether a date is left on screen, changed or not. */
const isShowing = (series: Series<SeriesEvent>) =>
  !datesOf(series, Number.NEGATIVE_INFINITY, Number.POSITIVE_INFINITY).next()
    .done || series.changes.some(({ day }) => gives(series, day))

/** The series once it is changed, from the open date on or whole, but not a number of times. */
function endlessAfter(
  opened: DateOfSeries,
  { day, days, hours, rule, isRepetitionNew }: TypedChange,
  answer: "following" | "all",
  zoneClock: ZoneClock,
): Series<SeriesEvent> | null {
  const { series } = opened
  const isCut = answer === "following"
  const moved = moveRule(series.repeat, days)
  const isFromForm = isCut || (isRepetitionNew && !hasBefore(opened))
  const from = isFromForm ? dayOfNumber(day) : moved.from
  const repeat = readRepeat(withParts({ ...moved, from }, rule), (zone) =>
    openWallClock(zone, zoneClock),
  )
  if (!repeat) return null
  const start = isCut
    ? opened.day
    : (readDateOf(series.event.partOf)?.day ??
      nameOf(repeat, numberOfDay(repeat.from)))
  return {
    ...series,
    ...hours,
    repeat,
    first: numberOfDay(start) + repeat.shift,
    last: series.last + days,
  }
}

/** The series that an answer leaves, on the day that its number of times makes. */
function seriesAfter(
  opened: DateOfSeries,
  typed: TypedChange,
  answer: "following" | "all",
  zoneClock: ZoneClock,
): Series<SeriesEvent> | null {
  const series = endlessAfter(opened, typed, answer, zoneClock)
  const { times } = typed.rule
  if (!series || times === undefined) return series
  const until = untilAfter(withChangedDates(opened, typed, series), {
    from: typed.day,
    times,
  })
  return until && { ...series, repeat: { ...series.repeat, until } }
}

/**
 * What the student changed in a series, and what each answer leaves of it. An answer that
 * leaves no date is not given, nor is "all" when a new repetition counted from the first
 * date does not give the day of the form.
 */
export function changeSeries(
  opened: DateOfSeries,
  {
    form,
    repeat,
  }: Pick<Extract<SeriesEdit, { do: "change" }>, "form" | "repeat">,
  clock: ZoneClock,
): SeriesChange {
  const typed = readChange(opened, form, repeat ?? {})
  const [rest, all] = (["following", "all"] as const).map((answer) =>
    seriesAfter(opened, typed, answer, clock),
  )
  const isFirst = !hasBefore(opened)
  const isOnForm =
    isFirst ||
    !typed.isRepetitionNew ||
    (rest &&
      all &&
      gives(all, nameOf(all.repeat, numberOfDay(rest.repeat.from))))
  const { until } = moveRule(opened.series.repeat, typed.days)
  const { rule, isRepetitionNew } = typed
  const isEndNew =
    rule.times === undefined
      ? rule.until !== undefined && rule.until !== until
      : [rest, all].every((one) => one?.repeat.until !== until)
  return {
    ...typed,
    isRuleChanged: isRepetitionNew || isEndNew,
    following: !isFirst && rest && isShowing(rest) ? rest : null,
    all: isOnForm && all && isShowing(all) ? all : null,
  }
}
