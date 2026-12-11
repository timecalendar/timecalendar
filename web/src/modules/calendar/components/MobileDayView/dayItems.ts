import { addDays } from "date-fns"
import { eventInterval, overlaps } from "../../business/dateHelpers"
import type { WorkspaceEvent } from "../../types"

export type DayItem = { event: WorkspaceEvent; start: Date; end: Date }

/** The day's events clipped to the day: all-day first, then by start. */
export function collectDayItems(
  events: readonly WorkspaceEvent[],
  dayStartTime: number,
): DayItem[] {
  const day = { start: new Date(dayStartTime), end: addDays(dayStartTime, 1) }
  return events
    .map((event) => ({ event, interval: eventInterval(event) }))
    .filter(({ interval }) => overlaps(interval, day))
    .map(({ event, interval }) => ({
      event,
      start: interval.start < day.start ? day.start : interval.start,
      end: interval.end > day.end ? day.end : interval.end,
    }))
    .sort(
      (a, b) =>
        Number(b.event.allDay) - Number(a.event.allDay) ||
        a.start.getTime() - b.start.getTime(),
    )
}

/**
 * Where the "now" marker goes on today's list: before the first timed course
 * still ahead (or at the end); -1 on any other day.
 */
export function nowMarkerIndex(
  items: readonly DayItem[],
  now: Date,
  isToday: boolean,
): number {
  if (!isToday) return -1
  const index = items.findIndex(
    ({ event, start }) => !event.allDay && start > now,
  )
  return index === -1 ? items.length : index
}
