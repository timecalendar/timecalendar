import { addDays, differenceInCalendarDays, format } from "date-fns"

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

export const noonOf = (date: string) =>
  fromDateTimeText({ date, time: "12:00" })

/** The day in a date field, or null while it is incomplete. */
export const dayOf = ({ date }: Pick<DateTimeText, "date">): string | null =>
  Number.isNaN(noonOf(date).getTime()) ? null : date

/** So many days after a day in the text of its field. */
export const daysAfter = (day: string, days: number): string =>
  toDateTimeText(addDays(noonOf(day), days)).date

/** The days from one to the other. Not a number while one of them is incomplete. */
export const daysBetween = (day: string, other: string): number =>
  differenceInCalendarDays(noonOf(other), noonOf(day))
