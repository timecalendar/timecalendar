import { addDays, DAYS_PER_WEEK, startOfWeek } from "./dates.ts"
import type { TimetableEvent } from "./types.ts"
import { overlapsRange } from "./week-layout.ts"

export function hasEventsInWeek(
  events: readonly TimetableEvent[],
  weekStart: Date,
): boolean {
  const weekEnd = addDays(weekStart, DAYS_PER_WEEK)
  return events.some((event) => overlapsRange(event, weekStart, weekEnd))
}

/**
 * Monday of the first week strictly after the week of `weekStart` that has at
 * least one event, or null when nothing is scheduled later. An event that
 * started earlier but runs into a later week counts for that week.
 */
export function findNextWeekWithEvents(
  events: readonly TimetableEvent[],
  weekStart: Date,
): Date | null {
  const nextWeekStart = addDays(startOfWeek(weekStart), DAYS_PER_WEEK)
  let earliest: number | null = null
  for (const event of events) {
    const end = Math.max(event.end.getTime(), event.start.getTime() + 1)
    if (end <= nextWeekStart.getTime()) continue
    const start = Math.max(event.start.getTime(), nextWeekStart.getTime())
    if (earliest === null || start < earliest) earliest = start
  }
  return earliest === null ? null : startOfWeek(new Date(earliest))
}
