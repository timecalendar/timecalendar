import type { WorkspaceEvent } from "../types"
import { inOrder, nextDates, type TimetableEvents } from "./eventDates"

/** The next timed, non-canceled course after `now`. */
export function findNextCourse(
  events: TimetableEvents,
  now: Date,
): WorkspaceEvent | null {
  const nowIso = now.toISOString()
  const dates = nextDates(events, now)
  // An event that repeats is at the date going on: its next one is the one after that.
  const following = dates
    .filter(({ day, start, end }) => day && start <= nowIso && end > nowIso)
    .flatMap(({ end }) => nextDates(events, new Date(end)))
  const all = following.length > 0 ? inOrder(dates, following) : dates
  return (
    all.find(
      (event) => !event.allDay && !event.canceled && event.start > nowIso,
    ) ?? null
  )
}
