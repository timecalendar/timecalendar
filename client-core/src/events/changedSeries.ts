import { datesOf } from "./dates"
import { type Day, dayOfNumber, numberOfDay } from "./days"
import { gives, nameOf, readDateOf, type Series } from "./families"
import { leftBy, untilAfter } from "./leftDates"
import { type DateOfSeries, hasBefore, numberOf, startOf } from "./openDate"
import { daysOfRule, readRepeat } from "./repeat"
import type { SeriesEdit, SeriesEvent } from "./seriesEdit"
import {
  dayShown,
  isShownBy,
  moveRule,
  newNameOf,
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

/** What the answers are read with: every series, those of its family among them. */
type Context = { all: readonly Series<SeriesEvent>[]; clock: ZoneClock }

/**
 * The name of the first date of a new repetition. On an earlier day than the open date, it
 * takes the name of that day, so that no event of its own holds the open date. Not over
 * another date, which stays where it is, nor over the start of another part: that one would
 * end this part, and show the dates that the open one covers.
 */
function startOnForm(
  { series, day }: DateOfSeries,
  name: Day,
  all: Context["all"],
): Day {
  if (name >= day) return day
  const starts = series.starts.filter((start) => start >= name && start <= day)
  if (starts.length > (startOf(series) >= name ? 1 : 0)) return day
  const isTaken = all.some(
    (one) =>
      one.family === series.family &&
      (one.changed.some(
        (date) => date.day !== null && date.day >= name && date.day < day,
      ) ||
        !datesOf(one, numberOf(one, name), numberOf(one, day) - 1).next().done),
  )
  return isTaken ? day : name
}

/** The series once it is changed, from the open date on or whole, but not a number of times. */
function endlessAfter(
  opened: DateOfSeries,
  { day, days, hours, rule, isRepetitionNew }: TypedChange,
  answer: "following" | "all",
  { all, clock }: Context,
): Series<SeriesEvent> | null {
  const { series } = opened
  const isCut = answer === "following"
  const moved = moveRule(series.repeat, days)
  const isFromForm = isCut || (isRepetitionNew && !hasBefore(opened))
  const from = isFromForm ? dayOfNumber(day) : moved.from
  const repeat = readRepeat(withParts({ ...moved, from }, rule), (zone) =>
    openWallClock(zone, clock),
  )
  if (!repeat) return null
  const onForm = startOnForm(opened, nameOf(repeat, day), all)
  const part = readDateOf(series.event.partOf)?.day
  const startOfAll = () => {
    if (!part) return nameOf(repeat, numberOfDay(repeat.from))
    return isFromForm && onForm < part ? onForm : part
  }
  const start = isCut ? onForm : startOfAll()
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
  context: Context,
): Series<SeriesEvent> | null {
  const series = endlessAfter(opened, typed, answer, context)
  const { times } = typed.rule
  if (!series || times === undefined) return series
  // Once is the open date alone, when the picked days leave it out.
  if (times === 1 && typed.isLeftOut) return null
  const until = untilAfter(leftBy(opened, typed, series), times)
  return until === null
    ? null
    : { ...series, repeat: { ...series.repeat, until } }
}

/**
 * Whether a new repetition counted from the first date gives the same dates as the one
 * that is counted from the day of the form, from that day on.
 */
function isSameOnForm(
  opened: DateOfSeries,
  typed: TypedChange,
  { rest, all }: Record<"rest" | "all", Series<SeriesEvent>>,
): boolean {
  const { series, day, own } = opened
  const { onForm, day: from } = typed
  if (!gives(all, nameOf(all.repeat, numberOfDay(rest.repeat.from))))
    return false
  // Between the day of the form and the open date, only one that starts by then has dates.
  const shown = dayShown(onForm, series.clock)
  if (rest.first <= shown) return true
  // The open date is the one of the series on the day of the form, or shows beside it.
  const isOne = from === shown && isShownBy(all, onForm)
  // An event of its own that keeps its old name still hides the old day.
  const isKept = own !== null && newNameOf(opened, typed, all) === null
  for (const number of daysOfRule(all.repeat, shown, numberOf(series, day))) {
    const name = nameOf(all.repeat, number)
    if (isKept && name === day) continue
    // The open date leaves its old day, which "all" gives again.
    const isOpen = isOne && number === shown
    const isGiven = !isOpen && !all.hidden.has(name)
    const isChanged = all.changes.some((date) => date.day === name)
    if (name === day || isGiven || isChanged) return false
  }
  return true
}

/**
 * What the student changed in a series, and what each answer leaves of it. An answer that
 * leaves no date is not given, nor is "all" when a new repetition counted from the first
 * date does not give the same dates from the day of the form on.
 */
export function changeSeries(
  opened: DateOfSeries,
  {
    form,
    repeat,
  }: Pick<Extract<SeriesEdit, { do: "change" }>, "form" | "repeat">,
  context: Context,
): SeriesChange {
  const typed = readChange(opened, form, repeat ?? {})
  const [rest, all] = (["following", "all"] as const).map((answer) =>
    seriesAfter(opened, typed, answer, context),
  )
  const isFirst = !hasBefore(opened)
  const isOnForm =
    isFirst ||
    !typed.isRepetitionNew ||
    (rest && all && isSameOnForm(opened, typed, { rest, all }))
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
