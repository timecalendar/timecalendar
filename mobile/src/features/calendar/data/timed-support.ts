import { dayKey } from "./day-key"
import type { CalendarEvent, TimedCalendarEventV1 } from "./types"

const MS_PER_DAY = 86_400_000

/**
 * Where a timed event is drawn on Day/Week pages:
 * - `timeline`: inside the time grid. An event touching one display-zone day
 *   is one tile; an event shorter than 24 hours that crosses midnight
 *   (23:00–01:00, or a Paris afternoon seen from Tokyo) is split into one tile
 *   per display-zone day it touches.
 * - `all-day`: in the all-day lane of every display-zone day it touches. A
 *   timed event lasting 24 hours or more that crosses midnight would otherwise
 *   fill whole columns and hide everything else that day.
 */
export type TimedEventPlacement = "timeline" | "all-day"

export type TimedEventSupport =
  | {
      supported: true
      event: TimedCalendarEventV1
      shape: "point" | "interval"
      placement: TimedEventPlacement
    }
  | {
      supported: false
      reason: "date-only" | "invalid-zone"
    }

export function classifyTimedEventSupport(
  event: CalendarEvent,
  displayZone: string,
): TimedEventSupport {
  if (event.kind === "date-only")
    return { supported: false, reason: "date-only" }
  const duration = event.endsAt.getTime() - event.startsAt.getTime()
  const shape = duration === 0 ? "point" : "interval"

  let startKey: string
  let exclusiveEndKey: string
  try {
    startKey = dayKey(event.startsAt, displayZone)
    exclusiveEndKey =
      shape === "point"
        ? startKey
        : dayKey(new Date(event.endsAt.getTime() - 1), displayZone)
  } catch {
    return { supported: false, reason: "invalid-zone" }
  }

  const placement =
    startKey !== exclusiveEndKey && duration >= MS_PER_DAY
      ? "all-day"
      : "timeline"
  return { supported: true, event, shape, placement }
}
