import { dateOn, datesOf } from "./dates"
import { type Day, numberOfDay } from "./days"
import {
  type DatedEvent,
  gives,
  nameOf,
  openContent,
  type Series,
} from "./families"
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

/** Null when this date shows no more: it changed while the question was open. */
export function findOpenDate(
  content: SeriesContent,
  open: OpenDate,
  clock: ZoneClock,
): { opened: Opened; all: Series<SeriesEvent>[] } | null {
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
      return { opened: { series, day: changed.day, own: changed.event }, all }
    if (series.event.id !== open.event) continue
    const { day } = open
    return day && gives(series, day) && !series.hidden.has(day)
      ? { opened: { series, day, own: null }, all }
      : null
  }
  const lone = alone.find(({ event }) => event.id === open.event)
  return lone ? { opened: { series: null, event: lone.event }, all } : null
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
