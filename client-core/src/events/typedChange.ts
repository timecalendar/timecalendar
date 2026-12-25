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
import { gives, nameOf, type Series } from "./families"
import { type DateOfSeries, givenBySeries, numberOf, startOf } from "./openDate"
import { daysOfRule, readRepeat, type Repeat } from "./repeat"
import type { EventTime, RuleChange, SeriesEvent } from "./seriesEdit"
import { openWallClock, type WallClock, type ZoneClock } from "./zones"

// What the student changed, counted on the clock of the rule: a number of days, an
// hour, a length, and parts of the rule. Only that difference goes to the other dates.

type TimeChange = NonNullable<
  { time?: { before: EventTime; after: EventTime } }["time"]
>

/** The hours of a series, from the midnight before its start. */
type Hours = Pick<Series<SeriesEvent>, "start" | "end" | "length">

export type TypedChange = {
  /** For the open date, exactly as typed. Null when nothing changed. */
  time: EventTime | null
  /** By how many days the other dates move, and their new hours. */
  days: number
  hours: Hours | null
  rule: RuleChange
  /** The day or the hour stays on the open date, because the others cannot follow. */
  isTimeLeft: boolean
  isRuleChanged: boolean
}

export const isSameTime = (a: EventTime, b: EventTime) =>
  a.startsAt.getTime() === b.startsAt.getTime() &&
  a.endsAt.getTime() === b.endsAt.getTime()

const lengthOf = ({ startsAt, endsAt }: EventTime) =>
  endsAt.getTime() - startsAt.getTime()

export function wallTimeOf(time: EventTime, clock: WallClock) {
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

/** The first date stays, except when the picked days leave it out. */
export function withParts(rule: Repeat, change: RuleChange): Repeat {
  const unit = change.unit ?? rule.unit
  const weekdays =
    unit === "week"
      ? [...(change.weekdays ?? rule.weekdays ?? [])].sort((a, b) => a - b)
      : []
  return {
    ...rule,
    unit,
    from: dayOfNumber(firstPicked(weekdays, numberOfDay(rule.from))),
    every: change.every ?? rule.every,
    weekdays: weekdays.length > 1 ? weekdays : null,
    until: change.until === undefined ? rule.until : change.until,
  }
}

export const isSameRule = (a: Repeat, b: Repeat) =>
  a.from === b.from &&
  a.shift === b.shift &&
  a.every === b.every &&
  a.unit === b.unit &&
  a.until === b.until &&
  a.zone === b.zone &&
  a.weekdays?.join() === b.weekdays?.join()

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

/**
 * The form moves the start to the first picked day when the picked days leave it out.
 * The student picked days then, and moved nothing.
 */
const isMovedByPicks = (
  { repeat }: Series<SeriesEvent>,
  { weekdays = [] }: RuleChange,
  before: number,
  after: number,
) =>
  before !== after &&
  weekdays.length > 0 &&
  !(repeat.unit === "week" && !repeat.weekdays && weekdays.length === 1) &&
  firstPicked(weekdays, before) === after

export function readChange(
  opened: DateOfSeries,
  { time, rule }: { time?: TimeChange | undefined; rule: RuleChange },
): TypedChange {
  const { series, own } = opened
  const { clock, repeat } = series
  const typed: TypedChange = {
    time: null,
    days: 0,
    hours: null,
    rule,
    isTimeLeft: false,
    isRuleChanged: false,
  }
  if (time) {
    let { after } = time
    const [old, shown] = [
      wallTimeOf(time.before, clock),
      wallTimeOf(after, clock),
    ]
    if (isMovedByPicks(series, rule, old.day, shown.day)) {
      const at = (hour: number) =>
        new Date(clock.instantOf(old.day * DAY_MS + hour))
      after = { startsAt: at(shown.start), endsAt: at(shown.end) }
      shown.day = old.day
    }
    const days = shown.day - old.day
    const isStartChanged = shown.start !== old.start
    // A night keeps its length in one of the two ways when it moves over a change of hour.
    const isLengthChanged =
      shown.end - shown.start !== old.end - old.start &&
      lengthOf(after) !== lengthOf(time.before)
    if (days !== 0 || isStartChanged || isLengthChanged) {
      const hasOwnTime =
        own !== null && !isSameTime(own.time, givenBySeries(opened))
      const isFollowed = !hasOwnTime && canMove(opened, days)
      const start = isStartChanged ? shown.start : series.start
      typed.time = after
      typed.isTimeLeft = !isFollowed
      typed.days = isFollowed ? days : 0
      if (!hasOwnTime && (isStartChanged || isLengthChanged))
        typed.hours = {
          start,
          end:
            start +
            (isLengthChanged
              ? shown.end - shown.start
              : series.end - series.start),
          length: isLengthChanged ? lengthOf(after) : series.length,
        }
    }
  }
  const moved = moveRule(repeat, typed.days)
  typed.isRuleChanged = !isSameRule(withParts(moved, rule), moved)
  return typed
}

/** Whether a date is left on screen, changed or not. */
const isShowing = (series: Series<SeriesEvent>) =>
  !datesOf(series, Number.NEGATIVE_INFINITY, Number.POSITIVE_INFINITY).next()
    .done ||
  series.changed.some(({ day }) => day !== null && gives(series, day))

/**
 * The series once it is changed, whole or from the date `cut` on. Null when no date
 * would be left to it: its new rule starts after its end, or after the next part, or
 * gives only dates that the student removed.
 */
export function changeSeries(
  { series, own }: DateOfSeries,
  { days, hours, rule }: TypedChange,
  zoneClock: ZoneClock,
  cut?: Day,
): Series<SeriesEvent> | null {
  const start = cut ?? startOf(series)
  const nextPart = series.starts.find((day) => day > startOf(series))
  const from = cut ? dayOfNumber(numberOf(series, cut)) : series.repeat.from
  const repeat = readRepeat(
    withParts(moveRule({ ...series.repeat, from }, days), rule),
    (zone) => openWallClock(zone, zoneClock),
  )
  if (!repeat) return null
  if (nextPart && nameOf(repeat, numberOfDay(repeat.from)) >= nextPart)
    return null
  const next = {
    ...series,
    ...hours,
    repeat,
    first: numberOfDay(start) + repeat.shift,
    last: series.last + days,
  }
  return own || isShowing(next) ? next : null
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

/** The rule of an event that starts to repeat, with its time if the picked days move it. */
export function readFirstRule(
  event: SeriesEvent,
  {
    time = event.time,
    rule,
  }: { time?: EventTime | undefined; rule: RuleChange },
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
    clock,
    start,
    end,
    length: lengthOf(time),
  }
  return { repeat, time: timeOfSeries(series) }
}
