import { type Day, lastClassStart } from "@timecalendar/client-core/events"
import { format } from "date-fns"
import type { WorkspaceEvent } from "../types"
import { nextDates, type TimetableEvents } from "./eventDates"

/** The next timed, non-canceled course after `now`. */
export function findNextCourse(
  events: TimetableEvents,
  now: Date,
): WorkspaceEvent | null {
  const nowIso = now.toISOString()
  const list = nextDates(events, now, { toCome: true })
  let lo = 0
  let hi = list.length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (list[mid]!.start <= nowIso) lo = mid + 1
    else hi = mid
  }
  for (let i = lo; i < list.length; i++) {
    const event = list[i]!
    if (!event.allDay && !event.canceled && event.start > nowIso) return event
  }
  return null
}

/** The day of the last course of the timetable, without the events of the student's own. */
export function lastCourseDay({
  once,
}: Pick<TimetableEvents, "once">): Day | null {
  const last = lastClassStart(
    once.filter(({ personalId }) => personalId === undefined),
  )
  return last && format(last, "yyyy-MM-dd")
}
