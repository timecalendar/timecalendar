import {
  withStart,
  type EventFormValues,
} from "@timecalendar/client-core/events"
import { addDays, format, isSameDay } from "date-fns"

/** The values of a native date field and a native time field. */
export type DateTimeText = { date: string; time: string }

/** A moment on the browser's clock; empty fields when it is not one. */
export const toDateTimeText = (value: Date): DateTimeText =>
  Number.isNaN(value.getTime())
    ? { date: "", time: "" }
    : { date: format(value, "yyyy-MM-dd"), time: format(value, "HH:mm") }

/**
 * The moment that the two fields show, or an invalid date while they are
 * incomplete. A browser reads a year being typed as 0002, 0020, then 0202:
 * those are incomplete too. An hour that the change to summer time skips
 * becomes the hour after it.
 */
export function fromDateTimeText({ date, time }: DateTimeText): Date {
  const value = new Date(`${date}T${time}`)
  return value.getFullYear() >= 1000 ? value : new Date(Number.NaN)
}

/** The day after a date in the text of its field; an empty field stays empty. */
export const dayAfter = (date: string): string =>
  toDateTimeText(addDays(fromDateTimeText({ date, time: "12:00" }), 1)).date

/**
 * The end that goes with a new start: the event keeps its duration. An end that
 * is wrong on the day of the start has none to keep. Its hour stays, on the new
 * day, as the form shows one date for both.
 */
export function endAfterStart(before: EventFormValues, startsAt: Date): Date {
  const { startsAt: start, endsAt: end } = before
  if (end > start || !isSameDay(start, end))
    return withStart(before, startsAt).endsAt
  return fromDateTimeText({
    date: toDateTimeText(startsAt).date,
    time: toDateTimeText(end).time,
  })
}
