import { DAY_MS, dayOfNumber } from "./days"
import { withStart } from "./defaults"
import {
  dayAt,
  type FormClock,
  type FormHours,
  hoursOf,
  onDayOf,
  openFormClock,
  replacedDayAfter,
  type TypedDays,
  withEventMoved,
  withHoursNow,
  withHoursTyped,
} from "./formDay"
import type { EventTime } from "./seriesEdit"
import type { WallClock } from "./zones"

const MINUTE_MS = 60 * 1000

// The start and the end of an open form whose fields always hold a whole moment, as those of
// a phone do. What the student typed stays, and the rest is what the event has now.

export type FormTime = TypedDays &
  FormHours & {
    /** As the student left it: a day where the event only passes leaves nothing here. */
    left: EventTime
  }

export const openFormTime = (first: EventTime): FormTime => ({
  ...hoursOf(first),
  left: first,
  replacedDay: null,
  isEndDayTyped: false,
})

/** The form once its event has the hours of this time. */
function withTimeNow(
  form: FormTime,
  now: EventTime,
  formClock: FormClock,
): FormTime {
  const next = withHoursNow(form, now, formClock)
  if (next === form) return form
  const { left, replacedDay, isStartTyped, isEndTyped } = form
  if (replacedDay === null) return { ...next, left: next.asked }
  const startsAt = isStartTyped
    ? left.startsAt
    : onDayOf(now, left.startsAt, formClock).startsAt
  const endsAt = isEndTyped ? left.endsAt : withStart(now, startsAt).endsAt
  return { ...next, left: { startsAt, endsAt } }
}

/** What the form shows while its event has this time. */
export function timeOnForm(
  form: FormTime,
  now: EventTime,
  formClock: FormClock,
): EventTime {
  const { left, asked, replacedDay } = withTimeNow(form, now, formClock)
  const eventDay = now.startsAt
  const clock = openFormClock(formClock)
  const isThere = dayAt(clock, left.startsAt) === dayAt(clock, eventDay)
  return replacedDay !== null || isThere
    ? left
    : withEventMoved(asked, form, eventDay, formClock)
}

/**
 * What was picked over a moment. A field gives a day and an hour together: only the one that
 * is not on screen was typed. When the clocks skip the hour that was asked for, the next day
 * shows it again.
 */
function readPicked(
  clock: WallClock,
  { shown, asked, picked }: { shown: Date; asked: Date; picked: Date },
) {
  const hourOf = (moment: Date) =>
    clock.shownAt(moment.getTime()) - dayAt(clock, moment) * DAY_MS
  // A field can forget the seconds.
  const minuteOf = (moment: Date) => Math.floor(hourOf(moment) / MINUTE_MS)
  const at = (day: number, hour: number) =>
    new Date(clock.instantOf(day * DAY_MS + hour))
  const day = dayAt(clock, picked)
  const isDayTyped = day !== dayAt(clock, shown)
  const isAsked =
    at(dayAt(clock, shown), hourOf(asked)).getTime() === shown.getTime()
  const kept = at(day, hourOf(isAsked ? asked : shown))
  const isHourTyped = ![shown, kept].some(
    (moment) => minuteOf(moment) === minuteOf(picked),
  )
  // An hour that comes twice stays the one that it was.
  const moment = isHourTyped ? picked : isDayTyped ? kept : shown
  return { moment, day, isDayTyped, isHourTyped }
}

/** The student picked another start, and the event keeps its duration. */
export function withStartPicked(
  before: FormTime,
  picked: Date,
  now: EventTime,
  formClock: FormClock,
): FormTime {
  const clock = openFormClock(formClock)
  const form = withTimeNow(before, now, formClock)
  const shown = timeOnForm(form, now, formClock)
  const start = readPicked(clock, {
    shown: shown.startsAt,
    asked: form.asked.startsAt,
    picked,
  })
  const left = withStart(shown, start.moment)
  const { startsAt, endsAt } = left
  // An end that came before the start can be right again on this day: it is what was asked.
  const isEndRight = shown.endsAt <= shown.startsAt && endsAt > startsAt
  const isEndAsked = start.isHourTyped || form.isEndDayTyped || isEndRight
  const typed = {
    ...(start.isHourTyped && { startsAt }),
    ...(isEndAsked && { endsAt }),
  }
  return {
    ...withHoursTyped(form, typed, startsAt, formClock),
    left,
    replacedDay: start.isDayTyped
      ? replacedDayAfter(
          form.replacedDay,
          dayOfNumber(start.day),
          dayOfNumber(dayAt(clock, now.startsAt)),
        )
      : form.replacedDay,
  }
}

/** The student picked another end. */
export function withEndPicked(
  before: FormTime,
  picked: Date,
  now: EventTime,
  formClock: FormClock,
): FormTime {
  const clock = openFormClock(formClock)
  const form = withTimeNow(before, now, formClock)
  const { startsAt, endsAt: shown } = timeOnForm(form, now, formClock)
  const { first, asked } = form
  const end = readPicked(clock, { shown, asked: asked.endsAt, picked })
  const nights = dayAt(clock, first.endsAt) - dayAt(clock, first.startsAt)
  const isEndDayTyped = end.isDayTyped
    ? end.day - dayAt(clock, startsAt) !== nights
    : form.isEndDayTyped
  const endsAt = end.moment
  const next = { ...form, left: { startsAt, endsAt }, isEndDayTyped }
  return withHoursTyped(next, { endsAt }, startsAt, formClock)
}
