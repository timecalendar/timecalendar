import type { WorkspaceEvent } from "../types"
import { nextDates, type TimetableEvents } from "./eventDates"

/** The next timed, non-canceled course after `now`. */
export function findNextCourse(
  events: TimetableEvents,
  now: Date,
): WorkspaceEvent | null {
  const nowIso = now.toISOString()
  return (
    nextDates(events, now, { toCome: true }).find(
      (event) => !event.allDay && !event.canceled && event.start > nowIso,
    ) ?? null
  )
}
