import { dateOn, datesOf } from "./dates"
import { type Day, dayOfNumber, numberOfDay } from "./days"
import {
  type DatedEvent,
  gives,
  nameOf,
  openContent,
  readDateOf,
  type Series,
} from "./families"
import { REPEAT_LIMITS } from "./repeat"
import type { SeriesContent, SeriesEvent, OpenDate } from "./seriesEdit"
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
export type LoneEvent = { series: null; event: SeriesEvent }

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
  const { series: all, alone } = openContent(content, clock)
  // Two series that start on the same day can both hold it: each device takes the same one.
  const byId = [...all].sort((a, b) => (a.event.id < b.event.id ? -1 : 1))
  for (const series of byId) {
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
  return lone && isSameDate
    ? { opened: { series: null, event: lone }, all, content }
    : null
}

const isAnyOf = (dates: Iterable<unknown>) => {
  for (const _ of dates) return true
  return false
}

/** Whether another date of the series shows before this one. */
export const hasBefore = ({ series, day }: DateOfSeries): boolean =>
  series.changed.some((date) => date.day !== null && date.day < day) ||
  isAnyOf(datesOf(series, Number.NEGATIVE_INFINITY, numberOf(series, day) - 1))

export const hasAfter = ({ series, day }: DateOfSeries): boolean =>
  series.changed.some((date) => date.day !== null && date.day > day) ||
  isAnyOf(datesOf(series, numberOf(series, day) + 1, Number.POSITIVE_INFINITY))

/** What the series gives for this date, whatever the student changed in it. */
export const givenBySeries = ({ series, day }: DateOfSeries) =>
  dateOn(series, numberOf(series, day))

/** Two devices can each start a part on the same day. */
export const isStartShared = <E extends DatedEvent>(
  { starts }: Series<E>,
  start: Day,
) => starts.filter((day) => day === start).length > 1

/**
 * The other series that show the same dates, because two devices each started a part on
 * the same day. A mark or a later part hides the dates of both, so theirs are kept apart.
 */
export const othersOn = (
  series: Series<SeriesEvent>,
  all: readonly Series<SeriesEvent>[],
) =>
  all.filter(
    (other) =>
      other !== series &&
      other.family === series.family &&
      startOf(other) === startOf(series),
  )

/** Whether hiding this date would hide the one of another series. */
export const isDateShared = (
  { series }: DateOfSeries,
  day: Day,
  all: readonly Series<SeriesEvent>[],
): boolean => othersOn(series, all).some((other) => gives(other, day))

/** Its changed dates, but for those that another series still holds. */
export const changedOf = (
  series: Series<SeriesEvent>,
  all: readonly Series<SeriesEvent>[],
) =>
  series.changed.flatMap(({ event, day }) =>
    day !== null &&
    !all.some(
      (other) =>
        other !== series && other.changed.some((date) => date.event === event),
    )
      ? [{ event, day }]
      : [],
  )

/**
 * Whether the tasks that name the series show on this date, and on no other of the same
 * name: two devices can each have made an event of it.
 */
export const holdsTasksOfSeries = (opened: DateOfSeries): boolean =>
  !hasBefore(opened) &&
  !opened.series.changed.some(
    ({ event, day }) => day === opened.day && event !== opened.own,
  )

/** Those that would show the dates of the part that starts here, once it is gone. */
export const previousOf = (
  family: string,
  start: Day,
  all: readonly Series<SeriesEvent>[],
) =>
  all.filter(
    (series) =>
      series.family === family &&
      !isStartShared(series, start) &&
      series.starts.find((day) => day > startOf(series)) === start,
  )

/** The last day of a series that ends before this date. */
export const dayBefore = (series: Series<SeriesEvent>, day: Day) =>
  dayOfNumber(numberOf(series, day) - 1)

/** Whether an end can be saved there: a rule holds none after 2199. */
export const canEndBefore = (series: Series<SeriesEvent>, day: Day) =>
  series.repeat.until !== null || dayBefore(series, day) <= REPEAT_LIMITS.until
