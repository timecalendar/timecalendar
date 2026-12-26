import { datesOf } from "./dates"
import { type Day, DAY_MS, dayOfNumber, numberOfDay } from "./days"
import { gives, type Series } from "./families"
import { type DateOfSeries, numberOf } from "./openDate"
import { daysOfRule, untilAfterTimes } from "./repeat"
import type { SeriesEvent } from "./seriesEdit"
import {
  isShownBy,
  newNameOf,
  timeAfter,
  type TypedChange,
} from "./typedChange"

// Which dates a series has from one of them on, with those that the student changed.

/** What is on screen from the open date on. */
export type SeriesLeft = {
  series: Series<SeriesEvent>
  /** The day of the rule that the open date is on. The earlier ones are not counted. */
  from: number
  /**
   * The open date, when it stays beside a rule that does not give it. The form counts it
   * all the same, as the first one.
   */
  beside: Date | null
}

/** The dates that an edit leaves, with the changed ones where `planSeriesEdit` puts them. */
export function leftBy(
  opened: DateOfSeries,
  typed: TypedChange,
  next: Series<SeriesEvent>,
): SeriesLeft {
  const { series, day, own } = opened
  const { onForm: time, isRepetitionNew, day: from } = typed
  const changes = next.changes.map(({ event, day }) => ({
    event: {
      ...event,
      time: timeAfter(event, day, { series, next }) ?? event.time,
    },
    day,
  }))
  const isOnForm = isShownBy(next, time, isRepetitionNew ? undefined : day)
  if (!own && isOnForm)
    return { series: { ...next, changes }, from, beside: null }
  const others = changes.filter(({ event }) => event.id !== own?.id)
  const name = newNameOf(opened, typed, next) ?? day
  const hidden = new Set(next.hidden)
  // Its old name is free again, unless another device changed that date too.
  if (name !== day && !others.some((one) => one.day === day)) hidden.delete(day)
  hidden.add(name)
  // The day and the hour of the form always show.
  const event = { ...(own ?? series.event), time }
  const isCounted = gives(next, name) && numberOf(next, name) >= from
  return {
    series: { ...next, changes: [...others, { event, day: name }], hidden },
    from,
    beside: isCounted ? null : time.startsAt,
  }
}

/** How many events show for a day of the rule: none for a deleted date. */
function readerOfTimes(series: Series<SeriesEvent>): (day: number) => number {
  const { shift } = series.repeat
  // A name is slow to write, and only a few days have one here.
  const hidden = new Set(
    [...series.hidden].map((name) => numberOfDay(name) + shift),
  )
  const changed = new Map<number, number>()
  for (const { day: name } of series.changes) {
    const day = numberOfDay(name) + shift
    changed.set(day, (changed.get(day) ?? 0) + 1)
  }
  return (day) => changed.get(day) ?? (hidden.has(day) ? 0 : 1)
}

/** The day of the rule when it happened as many times, or null when it never does. */
export function untilAfter(
  { series, from, beside }: SeriesLeft,
  times: number,
): Day | null {
  const { repeat, first, last } = series
  // The rule then gives none of them.
  if (beside && times === 1) return dayOfNumber(from)
  const start = dayOfNumber(Math.max(first, from))
  const others = beside ? times - 1 : times
  return untilAfterTimes(repeat, others, start, readerOfTimes(series), last)
}

export type DatesLeft = {
  /** The next three dates, or fewer. */
  next: Date[]
  /** Null when they never end. */
  dates: { count: number; last: Date; lastDay: Day } | null
}

/** The dates from the open one on. Null when none is left. */
export function datesLeft({
  series,
  from,
  beside,
}: SeriesLeft): DatesLeft | null {
  const { repeat, last, changes, clock } = series
  const first = Math.max(series.first, from)
  const changed = changes
    .filter(({ day }) => gives(series, day) && numberOf(series, day) >= first)
    .map(({ event }) => event.time.startsAt)
  if (beside) changed.push(beside)
  const given: Date[] = []
  for (const { startsAt } of datesOf(series, first, last)) {
    given.push(startsAt)
    if (given.length === 3) break
  }
  const next = [...changed, ...given].sort(byTime).slice(0, 3)
  if (next.length === 0) return null
  if (repeat.until === null && last === Number.POSITIVE_INFINITY)
    return { next, dates: null }

  const timesOn = readerOfTimes(series)
  let count = beside ? 1 : 0
  for (const day of daysOfRule(repeat, first, last)) count += timesOn(day)
  const [end] = datesOf(series, first, last, "backwards")
  const latest = [...changed, ...(end ? [end.startsAt] : [])]
    .sort(byTime)
    .at(-1)
  if (!latest) return null
  const lastDay = dayOfNumber(
    Math.floor(clock.shownAt(latest.getTime()) / DAY_MS),
  )
  return { next, dates: { count, last: latest, lastDay } }
}

const byTime = (a: Date, b: Date) => a.getTime() - b.getTime()
