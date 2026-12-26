import { DAY_MS, type Day, numberOfDay } from "./days"
import type { EventFormValues } from "./form"
import type { SeenDate } from "./seenDate"
import type { EventTime } from "./seriesEdit"
import { openWallClock, type WallClock, type ZoneClock } from "./zones"

// The form of a date shows the day that will be saved. An edit of this device can put that
// date on another day while its form is open: the undo of the one before.

/** The clock on which a form shows its days and hours, and not the one of a rule. */
export type FormClock = { zone: string; clock: ZoneClock }

const UTC: WallClock = {
  shownAt: (instant) => instant,
  instantOf: (shown) => shown,
}

/** A device that does not know its own zone shows UTC. */
export const openFormClock = ({ zone, clock }: FormClock) =>
  openWallClock(zone, clock) ?? UTC

/** The day of this moment, as a number. */
export const dayAt = (clock: WallClock, moment: Date) =>
  Math.floor(clock.shownAt(moment.getTime()) / DAY_MS)

/**
 * The same hour, so many days later. On its own day, it is the same moment: an hour that comes
 * twice, when the clocks go back, would become the first of the two.
 */
const daysLater = (clock: WallClock, moment: Date, days: number) =>
  days === 0
    ? moment
    : new Date(clock.instantOf(clock.shownAt(moment.getTime()) + days * DAY_MS))

/** Whether this date is one of a series, or was. An event that shows once stays apart. */
export const isOfSeries = ({ isOnce, name }: SeenDate): boolean =>
  !isOnce || name !== null

/**
 * The same hours, on the day of this moment. A night keeps the hour of its end too when the
 * clocks change during it: only when that end is then before the start, its duration.
 */
export function onDayOf<T extends EventTime>(
  time: T,
  day: Date,
  formClock: FormClock,
): T {
  const clock = openFormClock(formClock)
  const days = dayAt(clock, day) - dayAt(clock, time.startsAt)
  if (days === 0) return time
  const startsAt = daysLater(clock, time.startsAt, days)
  const endsAt = daysLater(clock, time.endsAt, days)
  const duration = time.endsAt.getTime() - time.startsAt.getTime()
  const isTurned = duration > 0 && endsAt <= startsAt
  return {
    ...time,
    startsAt,
    endsAt: isTurned ? new Date(startsAt.getTime() + duration) : endsAt,
  }
}

type Form = {
  opened: EventFormValues
  saved: EventFormValues
  /** Goes with them: see `SeriesEdit`. */
  zone?: string
}

/** The form once its date is on the day of this moment. Typed over, the day stays so. */
export function withDayOf(form: Form, day: Date, formClock: FormClock): Form {
  const { opened, saved } = form
  const clock = openFormClock(formClock)
  if (dayAt(clock, opened.startsAt) !== dayAt(clock, saved.startsAt))
    return form
  return {
    ...form,
    opened: onDayOf(opened, day, formClock),
    saved: onDayOf(saved, day, formClock),
  }
}

/** The days that the student typed in an open form. */
export type TypedDays = {
  /**
   * The day of the event that the student typed another one over. Null once it is typed
   * back, and not when the event comes to the same day meanwhile.
   */
  replacedDay: Day | null
  /** The day of the end was typed, and is not as many days after the start as it was. */
  isEndDayTyped: boolean
}

/** The replaced day once the student types this one, while the event is on `eventDay`. */
export function replacedDayAfter(
  replacedDay: Day | null,
  typed: Day,
  eventDay: Day,
): Day | null {
  const before = replacedDay ?? eventDay
  // Typed back, it can still be another one than that of an event that moved meanwhile.
  const left = typed === before ? eventDay : before
  return typed === left ? null : left
}

/** The days from one to the other. */
export const daysBetween = (from: Day, to: Day): number =>
  numberOfDay(to) - numberOfDay(from)

/**
 * What an open form shows once its event is on the day of this moment. What nobody typed
 * goes there with its hours: the start, and the end as many days after it as it was.
 * `time` is always on the day where the form opened, with the hours that were typed: the
 * clocks can skip one of them on a day where the event was in between.
 */
export function withEventMoved<T extends EventTime>(
  time: T,
  { replacedDay, isEndDayTyped }: TypedDays,
  day: Date,
  formClock: FormClock,
): T {
  if (replacedDay !== null) return time
  const moved = onDayOf(time, day, formClock)
  return isEndDayTyped ? { ...moved, endsAt: time.endsAt } : moved
}

/** The hours of an open form. */
export type FormHours = {
  /** What the form opened with. */
  first: EventTime
  /** Its hours, or those typed over them, still on the day of `first`. */
  asked: EventTime
}

/**
 * `asked` once these were typed, in a form whose start is on the day of this moment. An hour
 * that this day shows for the first one is the first one.
 */
export function withHoursTyped(
  { first, asked }: FormHours,
  typed: Partial<EventTime>,
  { isEndDayTyped }: Pick<TypedDays, "isEndDayTyped">,
  day: Date,
  formClock: FormClock,
): EventTime {
  const clock = openFormClock(formClock)
  const days = dayAt(clock, first.startsAt) - dayAt(clock, day)
  const untouched = onDayOf(first, day, formClock)
  const askedFor = (name: keyof EventTime): Date => {
    const value = typed[name]
    if (!value) return asked[name]
    // The day of an end that was typed stays, wherever the start goes.
    if (name === "endsAt" && isEndDayTyped) return value
    if (value.getTime() === untouched[name].getTime()) return first[name]
    return daysLater(clock, value, days)
  }
  return { startsAt: askedFor("startsAt"), endsAt: askedFor("endsAt") }
}
