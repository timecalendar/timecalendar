import { datesOf, dateOn } from "./dates"
import {
  type Day,
  DAY_MS,
  dayOfNumber,
  monthOf,
  numberOfDay,
  type Weekday,
  weekdayOf,
} from "./days"
import { gives, nameOf, readDateOf, type Series } from "./families"
import {
  type DateOfSeries,
  givenBySeries,
  hasBefore,
  numberOf,
} from "./openDate"
import { changedEventFields } from "./form"
import { daysOfRule, readRepeat, type Repeat } from "./repeat"
import type {
  EventTime,
  RuleChange,
  SeriesEdit,
  SeriesEvent,
} from "./seriesEdit"
import { openWallClock, type WallClock, type ZoneClock } from "./zones"

// What the student changed, counted on the clock of the rule: a number of days, an
// hour, a length, and parts of the rule. Only that difference goes to the other dates.

type Change = Extract<SeriesEdit, { do: "change" }>
type TimeChange = { before: EventTime; after: EventTime }

/** The hours of a series, from the midnight before its start. */
type Hours = Pick<Series<SeriesEvent>, "start" | "end" | "length">

type TypedChange = {
  /** The day and the hour that the form shows when it is saved. */
  onForm: EventTime
  /** The day that the form gives to the series: not one that stays on the open date. */
  day: number
  /** By how many days the other dates move and keep their name, and their new hours. */
  days: number
  hours: Hours | null
  rule: RuleChange
  /** The day or the hour stays on the open date, because the others cannot follow. */
  isTimeLeft: boolean
  /** Another unit, interval or days of the week, and not only another end. */
  isRepetitionNew: boolean
  isRuleChanged: boolean
}

/** With the series that each answer leaves. Null when that answer cannot be given. */
export type SeriesChange = TypedChange & {
  following: Series<SeriesEvent> | null
  all: Series<SeriesEvent> | null
}

export const isSameTime = (a: EventTime, b: EventTime) =>
  a.startsAt.getTime() === b.startsAt.getTime() &&
  a.endsAt.getTime() === b.endsAt.getTime()

const lengthOf = ({ startsAt, endsAt }: EventTime) =>
  endsAt.getTime() - startsAt.getTime()

export const timeOf = ({ startsAt, endsAt }: EventTime): EventTime => ({
  startsAt,
  endsAt,
})

/** What the student typed in the form, and the day and the hour that it shows. */
export function readForm({ opened, saved }: Change["form"]) {
  const { time, ...texts } = changedEventFields(saved, opened)
  const onForm = timeOf(saved)
  return {
    texts,
    onForm,
    /** Null when the student typed no other time. */
    time: time ? { before: timeOf(opened), after: onForm } : null,
  }
}

function wallTimeOf(time: EventTime, clock: WallClock) {
  const shown = clock.shownAt(time.startsAt.getTime())
  const day = Math.floor(shown / DAY_MS)
  return {
    day,
    start: shown - day * DAY_MS,
    end: clock.shownAt(time.endsAt.getTime()) - day * DAY_MS,
  }
}

/** The first picked day from this one on. */
function firstPicked(weekdays: readonly Weekday[], from: number): number {
  for (let day = from; day < from + 7; day += 1)
    if (weekdays.includes(weekdayOf(day))) return day
  return from
}

const moveRule = (rule: Repeat, days: number): Repeat => ({
  ...rule,
  from: dayOfNumber(numberOfDay(rule.from) + days),
  shift: rule.shift + days,
  until: rule.until && dayOfNumber(numberOfDay(rule.until) + days),
})

/** The days of the week of a rule once it is changed. Empty when it has only its own day. */
const weekdaysAfter = (
  { unit, weekdays }: Repeat,
  change: RuleChange,
): readonly Weekday[] =>
  (change.unit ?? unit) === "week" ? (change.weekdays ?? weekdays ?? []) : []

/** The first date stays, except when the picked days leave it out. */
export function withParts(rule: Repeat, change: RuleChange): Repeat {
  const weekdays = [...weekdaysAfter(rule, change)].sort((a, b) => a - b)
  return {
    ...rule,
    unit: change.unit ?? rule.unit,
    from: dayOfNumber(firstPicked(weekdays, numberOfDay(rule.from))),
    every: change.every ?? rule.every,
    weekdays: weekdays.length > 1 ? weekdays : null,
    until: change.until === undefined ? rule.until : change.until,
  }
}

function hasNewRepetition(rule: Repeat, change: RuleChange): boolean {
  const { unit, every, weekdays, from } = withParts(rule, change)
  return (
    unit !== rule.unit ||
    every !== rule.every ||
    weekdays?.join() !== rule.weekdays?.join() ||
    from !== rule.from
  )
}

/**
 * Whether every date can move by as many days and keep its name. Several days of the week
 * cannot, nor can a month or a year whose new day is in another one, or does not exist
 * in the month of the first date.
 */
function canMove({ series, day }: DateOfSeries, days: number): boolean {
  if (days === 0) return true
  const { repeat } = series
  if (repeat.weekdays) return false
  const before = numberOf(series, day)
  const after = before + days
  const isCountedInMonths = repeat.unit === "month" || repeat.unit === "year"
  if (isCountedInMonths && monthOf(before) !== monthOf(after)) return false
  const moved = readRepeat(moveRule(repeat, days), () => ({}))
  return moved !== null && !daysOfRule(moved, after, after).next().done
}

/** The days between the two, and the hours of the series with those that changed. */
function differenceOf(
  { clock, ...series }: Series<SeriesEvent>,
  { before, after }: TimeChange,
): { days: number; hours: Hours | null } {
  const [old, shown] = [wallTimeOf(before, clock), wallTimeOf(after, clock)]
  // When the clocks skip an hour of the new day, another one shows, and nobody typed it.
  const at = (hour: number) => clock.instantOf(shown.day * DAY_MS + hour)
  const isStartChanged =
    shown.start !== old.start && at(old.start) !== after.startsAt.getTime()
  const length = old.end - old.start
  // A night moved alone to the one when the clocks change ends at another hour.
  const isSameNight = !isStartChanged && lengthOf(before) === lengthOf(after)
  const isLengthChanged =
    !isSameNight &&
    shown.end - shown.start !== length &&
    at(shown.start + length) !== after.endsAt.getTime()
  const days = shown.day - old.day
  if (!isStartChanged && !isLengthChanged) return { days, hours: null }
  const start = isStartChanged ? shown.start : series.start
  const typed = isLengthChanged ? shown : series
  return {
    days,
    hours: {
      start,
      end: start + typed.end - typed.start,
      length: isLengthChanged ? lengthOf(after) : series.length,
    },
  }
}

/** Whether the open date is already on another day or hour than the others. */
const hasOwnTime = (opened: DateOfSeries): boolean =>
  opened.own !== null && !isSameTime(opened.own.time, givenBySeries(opened))

/** The day of a new repetition: the one of the form, unless the others have another one. */
export const dayOnForm = (opened: DateOfSeries, saved: EventTime): number =>
  hasOwnTime(opened)
    ? numberOf(opened.series, opened.day)
    : wallTimeOf(saved, opened.series.clock).day

function readChange(
  opened: DateOfSeries,
  form: Change["form"],
  rule: RuleChange,
): TypedChange {
  const { series } = opened
  const { repeat, clock } = series
  const { time, onForm } = readForm(form)
  const day = numberOf(series, opened.day)
  const { days, hours } = time
    ? differenceOf(series, time)
    : { days: 0, hours: null }
  const isRepetitionNew = hasNewRepetition(repeat, rule)
  const weekdays = weekdaysAfter(repeat, rule)
  const isElsewhere = hasOwnTime(opened)
  // A new repetition starts on the day of the form, also when the series was moved
  // elsewhere meanwhile, but not on one that its days of the week leave out.
  const next = isRepetitionNew ? wallTimeOf(onForm, clock).day : day + days
  const isFollowed =
    !isElsewhere &&
    (isRepetitionNew
      ? next === day ||
        weekdays.length === 0 ||
        weekdays.includes(weekdayOf(next))
      : canMove(opened, days))
  // Days of the week keep their dates, whichever comes first.
  const moved =
    !isFollowed || (isRepetitionNew && weekdays.length > 0) ? 0 : days
  return {
    onForm,
    day: isFollowed ? next : day,
    days: moved,
    hours: isElsewhere ? null : hours,
    // Days picked as they already were change nothing, also when the day moves.
    rule:
      isRepetitionNew || rule.until === undefined
        ? isRepetitionNew
          ? rule
          : {}
        : { until: rule.until },
    isTimeLeft: time !== null && !isFollowed,
    isRepetitionNew,
    isRuleChanged:
      isRepetitionNew ||
      (rule.until !== undefined &&
        rule.until !== moveRule(repeat, moved).until),
  }
}

/** Whether a date is left on screen, changed or not. */
const isShowing = (series: Series<SeriesEvent>) =>
  !datesOf(series, Number.NEGATIVE_INFINITY, Number.POSITIVE_INFINITY).next()
    .done || series.changes.some(({ day }) => gives(series, day))

/** Whether the series itself shows this time, under this name when there is one. */
export function isShownBy(
  series: Series<SeriesEvent>,
  time: EventTime,
  name?: Day,
): boolean {
  const number = wallTimeOf(time, series.clock).day
  const day = nameOf(series.repeat, number)
  return (
    (name ?? day) === day &&
    gives(series, day) &&
    !series.hidden.has(day) &&
    isSameTime(dateOn(series, number), time)
  )
}

/**
 * The date of a new repetition that the open date becomes, when it already was an event
 * of its own. With its old name, it would leave the series, and hide an old date that the
 * new rule can still give.
 */
export function newNameOf(
  opened: DateOfSeries,
  { onForm, day }: SeriesChange,
  next: Series<SeriesEvent>,
): Day | null {
  const name = nameOf(next.repeat, day)
  return opened.own && name !== opened.day && isShownBy(next, onForm, name)
    ? name
    : null
}

/** The rule from the open date on, for its words: nothing says that it leaves a date. */
export const ruleOnForm = (
  { series }: DateOfSeries,
  { day, days, rule }: TypedChange,
): Repeat =>
  withParts({ ...moveRule(series.repeat, days), from: dayOfNumber(day) }, rule)

/** The series once it is changed, from the open date on or whole. */
function seriesAfter(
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

/**
 * What the student changed in a series, and what each answer leaves of it. An answer that
 * leaves no date is not given, nor is "all" when a new repetition counted from the first
 * date does not give the day of the form.
 */
export function changeSeries(
  opened: DateOfSeries,
  { form, repeat }: Pick<Change, "form" | "repeat">,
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
  return {
    ...typed,
    following: !isFirst && rest && isShowing(rest) ? rest : null,
    all: isOnForm && all && isShowing(all) ? all : null,
  }
}

/**
 * The time to store for a series: its first date. When a clock skips the hour of that
 * date, the next one, because the hours of every date are read from there.
 */
export function timeOfSeries(series: Series<SeriesEvent>): EventTime {
  const dates = datesOf(
    { ...series, hidden: new Set() },
    Number.NEGATIVE_INFINITY,
    Number.POSITIVE_INFINITY,
  )
  let first: EventTime | null = null
  for (const { startsAt, endsAt } of dates) {
    const time = { startsAt, endsAt }
    const { start, end } = wallTimeOf(time, series.clock)
    first ??= time
    if (
      start === series.start &&
      (end === series.end || series.end <= series.start)
    )
      return time
  }
  return first ?? series.event.time
}

/** The date of the same name once the series is changed, if it still has one. */
export const dateIn = (series: Series<SeriesEvent>, day: Day) =>
  gives(series, day) ? dateOn(series, numberOf(series, day)) : null

/** The new time of a changed date that still had the one of its series. */
export function timeAfter(
  event: SeriesEvent,
  day: Day,
  { series, next }: Record<"series" | "next", Series<SeriesEvent>>,
): EventTime | null {
  const before = dateIn(series, day)
  const after = dateIn(next, day)
  return before && after && isSameTime(event.time, before)
    ? timeOf(after)
    : null
}

/** The rule of an event that starts to repeat, with its time if the picked days move it. */
export function readFirstRule(
  event: SeriesEvent,
  time: EventTime,
  rule: RuleChange,
  zoneClock: ZoneClock,
): { repeat: Repeat; time: EventTime } | null {
  const { unit, zone } = rule
  const clock = zone === undefined ? null : openWallClock(zone, zoneClock)
  if (!unit || !zone || !clock) return null
  const { day, start, end } = wallTimeOf(time, clock)
  const plain: Repeat = {
    from: dayOfNumber(day),
    shift: 0,
    every: 1,
    unit,
    weekdays: null,
    until: null,
    zone,
  }
  const repeat = readRepeat(withParts(plain, rule), () => clock)
  if (!repeat) return null
  const first = numberOfDay(repeat.from)
  if (first === day) return { repeat, time }
  const series: Series<SeriesEvent> = {
    event,
    repeat,
    family: event.id,
    starts: [],
    first,
    last: Number.POSITIVE_INFINITY,
    hidden: new Set(),
    changed: [],
    changes: [],
    clock,
    start,
    end,
    length: lengthOf(time),
  }
  return { repeat, time: timeOfSeries(series) }
}
