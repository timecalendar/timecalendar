import {
  type EventFormValues,
  type EventTime,
  type SeenDate,
} from "@timecalendar/client-core/events"
import { addDays, differenceInCalendarDays, isSameDay } from "date-fns"

// The form of a date shows the day that will be saved. An edit of this page can put that
// date on another day while its form is open: the undo of the one before.

/** Whether this date is one of a series, or was. An event that shows once stays apart. */
export const isOfSeries = ({ isOnce, name }: SeenDate): boolean =>
  !isOnce || name !== null

/**
 * The same hours, on the day of this moment. A night keeps the hour of its end too when the
 * clocks change during it: only when that end is then before the start, its duration.
 */
export function onDayOf<T extends EventTime>(time: T, day: Date): T {
  const days = differenceInCalendarDays(day, time.startsAt)
  if (days === 0) return time
  const startsAt = addDays(time.startsAt, days)
  const endsAt = addDays(time.endsAt, days)
  const duration = time.endsAt.getTime() - time.startsAt.getTime()
  const isTurned = duration > 0 && endsAt <= startsAt
  return {
    ...time,
    startsAt,
    endsAt: isTurned ? new Date(startsAt.getTime() + duration) : endsAt,
  }
}

type Form = { opened: EventFormValues; saved: EventFormValues }

/** The form once its date is on the day of this moment. Typed over, the day stays so. */
export const withDayOf = ({ opened, saved }: Form, day: Date): Form =>
  isSameDay(opened.startsAt, saved.startsAt)
    ? { opened: onDayOf(opened, day), saved: onDayOf(saved, day) }
    : { opened, saved }
