import { byStart, datesOf } from "./dates"
import { type Day, DAY_MS, dayOfNumber, numberOfDay } from "./days"
import { gives, type Series, type ShownDate } from "./families"
import type { DateOfSeries } from "./openDate"
import { daysOfRule, untilAfterTimes } from "./repeat"
import type { SeriesEvent } from "./seriesEdit"
import {
  isShownBy,
  newNameOf,
  timeAfter,
  type TypedChange,
} from "./typedChange"

// Which dates a series has from one of them on, with those that the student changed.

/** The series with the changed dates where `planSeriesEdit` leaves them. */
export function withChangedDates(
  opened: DateOfSeries,
  typed: TypedChange,
  next: Series<SeriesEvent>,
): Series<SeriesEvent> {
  const { series, day, own } = opened
  const { onForm: time, isRepetitionNew } = typed
  const changes = next.changes.map(({ event, day }) => ({
    event: {
      ...event,
      time: timeAfter(event, day, { series, next }) ?? event.time,
    },
    day,
  }))
  const isOnForm = isShownBy(next, time, isRepetitionNew ? undefined : day)
  if (!own && isOnForm) return { ...next, changes }
  const others = changes.filter(({ event }) => event.id !== own?.id)
  const name = newNameOf(opened, typed, next) ?? day
  const hidden = new Set(next.hidden)
  // Its old name is free again, unless another device changed that date too.
  if (name !== day && !others.some((one) => one.day === day)) hidden.delete(day)
  hidden.add(name)
  // The day and the hour of the form always show.
  const event = { ...(own ?? series.event), time }
  return { ...next, changes: [...others, { event, day: name }], hidden }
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
  series: Series<SeriesEvent>,
  { from, times }: { from: number; times: number },
): Day | null {
  const { repeat, first, last } = series
  const start = dayOfNumber(Math.max(first, from))
  return untilAfterTimes(repeat, times, start, readerOfTimes(series), last)
}

export type DatesLeft = {
  /** The next three dates, or fewer. */
  next: Date[]
  /** Null when they never end. */
  dates: { count: number; last: Date; lastDay: Day } | null
}

/** The dates of a series from a day of its rule on. Null when none is left. */
export function datesLeft(
  series: Series<SeriesEvent>,
  from: number,
): DatesLeft | null {
  const { repeat, last, changes, clock } = series
  const first = Math.max(series.first, from)
  const dates: ShownDate<SeriesEvent>[] = changes
    .filter(
      ({ day }) =>
        gives(series, day) && numberOfDay(day) + repeat.shift >= first,
    )
    .map(({ event, day }) => ({ event, day, ...event.time }))
  const changed = [...dates]
  for (const date of datesOf(series, first, last)) {
    dates.push(date)
    if (dates.length === changed.length + 3) break
  }
  const next = dates
    .sort(byStart)
    .slice(0, 3)
    .map(({ startsAt }) => startsAt)
  if (next.length === 0) return null
  if (repeat.until === null && last === Number.POSITIVE_INFINITY)
    return { next, dates: null }

  const timesOn = readerOfTimes(series)
  let count = 0
  for (const day of daysOfRule(repeat, first, last)) count += timesOn(day)
  const [end] = datesOf(series, first, last, "backwards")
  const [latest] = [...changed, ...(end ? [end] : [])]
    .sort(byStart)
    .slice(-1)
    .map(({ startsAt }) => startsAt)
  if (!latest) return null
  const lastDay = dayOfNumber(
    Math.floor(clock.shownAt(latest.getTime()) / DAY_MS),
  )
  return { next, dates: { count, last: latest, lastDay } }
}
