import {
  type EventFormValues,
  type EventTime,
  type SeenDate,
  withStart,
} from "@timecalendar/client-core/events"
import { isSameDay } from "date-fns"

// The form of a date shows the day that will be saved. An edit of this page can put that
// date on another day while its form is open: the undo of the one before.

/** Whether this date is one of a series, or was. An event that shows once stays apart. */
export const isOfSeries = ({ isOnce, name }: SeenDate): boolean =>
  !isOnce || name !== null

/** The same hours, on the day of this moment. */
export function onDayOf<T extends EventTime>(time: T, day: Date): T {
  const { startsAt } = time
  if (isSameDay(startsAt, day)) return time
  const [hours, minutes] = [startsAt.getHours(), startsAt.getMinutes()]
  const [year, month, date] = [day.getFullYear(), day.getMonth(), day.getDate()]
  return withStart(time, new Date(year, month, date, hours, minutes))
}

type Form = { opened: EventFormValues; saved: EventFormValues }

/** The form once its date is on the day of this moment. A day that was typed stays. */
export const withDayOf = ({ opened, saved }: Form, day: Date): Form => ({
  opened: onDayOf(opened, day),
  saved: isSameDay(opened.startsAt, saved.startsAt)
    ? onDayOf(saved, day)
    : saved,
})
