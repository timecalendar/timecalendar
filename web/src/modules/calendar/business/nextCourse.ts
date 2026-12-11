import type { WorkspaceEvent } from "../types"

/** The next timed, non-canceled course after `now` (events are sorted by start). */
export function findNextCourse(
  events: readonly WorkspaceEvent[],
  now: Date,
): WorkspaceEvent | null {
  const nowIso = now.toISOString()
  return (
    events.find(
      (event) => !event.allDay && !event.canceled && event.start > nowIso,
    ) ?? null
  )
}
