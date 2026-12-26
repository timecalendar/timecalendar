import { dateOn, datesOf, firstOf } from "./dates"
import { type Day, dayOfNumber, numberOfDay } from "./days"
import {
  type DatedEvent,
  gives,
  nameOf,
  openContent,
  readDateOf,
  type Series,
} from "./families"
import { type DateOf, REPEAT_LIMITS } from "./repeat"
import type {
  EventTime,
  OpenDate,
  SeriesAnswer,
  SeriesContent,
  SeriesEvent,
} from "./seriesEdit"
import type { ZoneClock } from "./zones"

// Where the open date stands in its series.

/** A date of a series. */
export type DateOfSeries = {
  series: Series<SeriesEvent>
  day: Day
  /** The event of its own that holds this date, once the student changed it. */
  own: SeriesEvent | null
}

/** An event that shows once, or a series whose rule is not understood. */
export type LoneEvent = {
  series: null
  event: SeriesEvent
  /** The name of the date that it replaces in a series whose rule is not understood. */
  unsure: DateOf | null
  /** The one that it replaces in two series. It is a date of neither. */
  shared: DateOf | null
}

export type Opened = DateOfSeries | LoneEvent

/** A date is before another one by its name, and not by the day that it was moved to. */
export const startOf = <E extends DatedEvent>({ repeat, first }: Series<E>) =>
  nameOf(repeat, first)

/** The day on screen that the rule gives for a name. */
export const numberOf = <E extends DatedEvent>(
  { repeat }: Series<E>,
  day: Day,
) => numberOfDay(day) + repeat.shift

export type Found = {
  opened: Opened
  all: Series<SeriesEvent>[]
  content: SeriesContent
}

/** Null when this date shows no more: it changed while the question was open. */
export function findOpenDate(
  content: SeriesContent,
  open: OpenDate,
  clock: ZoneClock,
): Found | null {
  const { series: all, alone, unsure, shared } = openContent(content, clock)
  for (const series of all) {
    const changed = series.changed.find(
      ({ event, day }) =>
        event.id === open.event ||
        (series.event.id === open.event && day === open.day),
    )
    if (changed?.day)
      return {
        opened: { series, day: changed.day, own: changed.event },
        all,
        content,
      }
    if (series.event.id !== open.event) continue
    const { day } = open
    return day && gives(series, day) && !series.hidden.has(day)
      ? { opened: { series, day, own: null }, all, content }
      : null
  }
  const lone = alone.find(({ event }) => event.id === open.event)?.event
  // A series that repeats no more keeps its id, and is not the date that was open.
  const isSameDate =
    open.day === null || readDateOf(lone?.partOf)?.day === open.day
  if (!lone || !isSameDate) return null
  const opened = {
    series: null,
    event: lone,
    unsure: unsure.get(lone.id) ?? null,
    shared: shared.get(lone.id) ?? null,
  }
  return { opened, all, content }
}

const isAnyOf = (dates: Iterable<unknown>) => {
  for (const _ of dates) return true
  return false
}

/** Whether the series has another date before this one, by its name. */
export const hasBefore = ({ series, day }: DateOfSeries): boolean =>
  series.changed.some((date) => date.day !== null && date.day < day) ||
  isAnyOf(datesOf(series, Number.NEGATIVE_INFINITY, numberOf(series, day) - 1))

export const hasAfter = ({ series, day }: DateOfSeries): boolean =>
  series.changed.some((date) => date.day !== null && date.day > day) ||
  isAnyOf(datesOf(series, numberOf(series, day) + 1, Number.POSITIVE_INFINITY))

/** What the series gives for this date, whatever the student changed in it. */
export const givenBySeries = ({ series, day }: DateOfSeries) =>
  dateOn(series, numberOf(series, day))

/** The day and the hours where the open date shows. */
export const timeNow = (opened: Opened): EventTime =>
  opened.series
    ? (opened.own?.time ?? givenBySeries(opened))
    : opened.event.time

/** Its dates that are events of their own. */
export const changedOf = (series: Series<SeriesEvent>) =>
  series.changed.flatMap(({ event, day }) => (day ? [{ event, day }] : []))

/**
 * Whether the tasks of the series show on a date that this answer is about. They show on
 * its first date on screen, which can be a later one that the student moved.
 */
export function isAboutTasks(
  { series, day, own }: DateOfSeries,
  answer: SeriesAnswer,
): boolean {
  if (answer === "all") return true
  const first = firstOf(series)
  return answer === "following"
    ? (first?.day ?? "") >= day
    : first?.day === day && first.event === (own ?? series.event)
}

/** The changed date that shows the tasks of the series, when its first date is one. */
export function firstChangedOf(series: Series<SeriesEvent>) {
  const event = firstOf(series)?.event
  return event === series.event ? undefined : event
}

/** Those that would show the dates of the part that starts here, once it is gone. */
export const previousOf = (
  family: string,
  start: Day,
  all: readonly Series<SeriesEvent>[],
) =>
  all.filter(
    (series) =>
      series.family === family &&
      series.starts.find((day) => day > startOf(series)) === start,
  )

/** The last day of a series that ends before this date. */
export const dayBefore = (series: Series<SeriesEvent>, day: Day) =>
  dayOfNumber(numberOf(series, day) - 1)

/** Whether an end can be saved there: a rule holds none after 2199. */
export const canEndBefore = (series: Series<SeriesEvent>, day: Day) =>
  series.repeat.until !== null || dayBefore(series, day) <= REPEAT_LIMITS.until
