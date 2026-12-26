import type { Day } from "@timecalendar/client-core/events"
import { format } from "date-fns"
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

/** The day of the last course of the timetable, without the events of the student's own. */
export function lastCourseDay({
  once,
}: Pick<TimetableEvents, "once">): Day | null {
  let last = ""
  for (const { personalId, allDay, canceled, start } of once)
    if (personalId === undefined && !allDay && !canceled && start > last)
      last = start
  return last === "" ? null : format(new Date(last), "yyyy-MM-dd")
}
