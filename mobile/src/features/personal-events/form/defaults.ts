import { fromZonedTime, toZonedTime } from "date-fns-tz"

import type { PersonalEvent } from "@/features/personal-events/data"

import type { EventFormValues } from "./types"

// Pure editing-state helpers for the personal-event editor (logic layer): the
// create defaults, the start→end duration shift and the dirty check. No React,
// no t(), no @/db — `now` and the display zone are injected so every rule is
// testable at a fixed instant.

const MINUTE_MS = 60 * 1000
const STEP_MINUTES = 30
export const DEFAULT_DURATION_MS = 60 * MINUTE_MS

/**
 * The next half-hour boundary on the display zone's wall clock, as Apple
 * Calendar seeds a new event: 14:37 → 15:00, 14:30:00 stays. Rounded on the
 * wall clock rather than on epoch time so 45-minute-offset zones land on :00
 * and :30 too.
 */
export function roundUpToHalfHour(now: Date, zone: string): Date {
  const wall = toZonedTime(now, zone)
  const exact =
    wall.getMinutes() % STEP_MINUTES === 0 &&
    wall.getSeconds() === 0 &&
    wall.getMilliseconds() === 0
  if (exact) return now
  const rounded = new Date(wall)
  rounded.setSeconds(0, 0)
  const minutes = rounded.getMinutes()
  rounded.setMinutes(minutes - (minutes % STEP_MINUTES) + STEP_MINUTES)
  return fromZonedTime(rounded, zone)
}

export function initialEventFormValues(
  existing: PersonalEvent | undefined,
  { now, zone, color }: { now: Date; zone: string; color: string },
): EventFormValues {
  if (existing !== undefined) {
    return {
      title: existing.title,
      startsAt: existing.startsAt,
      endsAt: existing.endsAt,
      color: existing.color,
      location: existing.location ?? "",
      description: existing.description ?? "",
    }
  }
  const startsAt = roundUpToHalfHour(now, zone)
  return {
    title: "",
    startsAt,
    endsAt: new Date(startsAt.getTime() + DEFAULT_DURATION_MS),
    color,
    location: "",
    description: "",
  }
}

/**
 * Moving the start carries the end along by the current duration, so moving a
 * meeting never produces an "end before start" error. A range the user has
 * already made empty or inverted has no duration to keep: the end stays put
 * and validation reports it.
 */
export function withStart(
  values: EventFormValues,
  startsAt: Date,
): EventFormValues {
  const duration = values.endsAt.getTime() - values.startsAt.getTime()
  return {
    ...values,
    startsAt,
    endsAt:
      duration > 0 ? new Date(startsAt.getTime() + duration) : values.endsAt,
  }
}

export function isEventFormDirty(
  values: EventFormValues,
  initial: EventFormValues,
): boolean {
  return (
    values.title !== initial.title ||
    values.location !== initial.location ||
    values.description !== initial.description ||
    values.color !== initial.color ||
    values.startsAt.getTime() !== initial.startsAt.getTime() ||
    values.endsAt.getTime() !== initial.endsAt.getTime()
  )
}
