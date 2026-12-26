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
const openClock = ({ zone, clock }: FormClock) =>
  openWallClock(zone, clock) ?? UTC

const dayAt = (clock: WallClock, moment: Date) =>
  Math.floor(clock.shownAt(moment.getTime()) / DAY_MS)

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
  const clock = openClock(formClock)
  const days = dayAt(clock, day) - dayAt(clock, time.startsAt)
  if (days === 0) return time
  const moved = (moment: Date) =>
    new Date(clock.instantOf(clock.shownAt(moment.getTime()) + days * DAY_MS))
  const [startsAt, endsAt] = [moved(time.startsAt), moved(time.endsAt)]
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
export function withDayOf(
  { opened, saved }: Form,
  day: Date,
  formClock: FormClock,
): Form {
  const clock = openClock(formClock)
  if (dayAt(clock, opened.startsAt) !== dayAt(clock, saved.startsAt))
    return { opened, saved }
  return {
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
 * goes there with its hours: the start, and the end as many days after it as it was. An
 * hour that is still the one of `first`, what the form opened with, is taken from there:
 * the clocks can have skipped it on the day before this one.
 */
export function withEventMoved<T extends EventTime>(
  time: T,
  first: EventTime,
  { replacedDay, isEndDayTyped }: TypedDays,
  day: Date,
  formClock: FormClock,
): T {
  if (replacedDay !== null) return time
  const [before, after] = [time.startsAt, day].map((moment) =>
    onDayOf(first, moment, formClock),
  ) as [EventTime, EventTime]
  const moved = onDayOf(time, day, formClock)
  const goes = (name: keyof EventTime) =>
    time[name].getTime() === before[name].getTime() ? after[name] : moved[name]
  const startsAt = goes("startsAt")
  const endsAt = isEndDayTyped ? time.endsAt : goes("endsAt")
  const isTurned = !isEndDayTyped && endsAt <= startsAt
  return { ...moved, startsAt, endsAt: isTurned ? moved.endsAt : endsAt }
}
