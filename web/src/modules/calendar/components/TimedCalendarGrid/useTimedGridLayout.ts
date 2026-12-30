import { useMemo } from "react"
import {
  computeSlotWindow,
  computeWorkWeekHiddenDays,
  eventsInRange,
  viewRange,
} from "../../business/dateHelpers"
import type { TimedViewMode, WorkspaceEvent } from "../../types"
import { toEventInput } from "./fullCalendarConfig"

// Canonical frozen references so FullCalendar never sees a spurious `hiddenDays`
// reference change on week navigation when the hidden weekend days stay the same.
const NO_HIDDEN_DAYS: number[] = []
const HIDE_SUNDAY: number[] = [0]
const HIDE_SATURDAY: number[] = [6]
const HIDE_WEEKEND: number[] = [0, 6]

function canonicalHiddenDays(days: readonly number[]): number[] {
  if (days.length === 0) return NO_HIDDEN_DAYS
  if (days.length === 2) return HIDE_WEEKEND
  if (days[0] === 0) return HIDE_SUNDAY
  if (days[0] === 6) return HIDE_SATURDAY
  return [...days]
}

/**
 * What the grid shows around `anchorTime`: the hidden weekend days of the
 * 5-day view, the hour window fitting the visible courses, and the events.
 */
export function useTimedGridLayout(
  events: readonly WorkspaceEvent[],
  view: TimedViewMode,
  anchorTime: number,
) {
  const range = useMemo(
    () => viewRange(view, new Date(anchorTime)),
    [view, anchorTime],
  )
  const visibleEvents = useMemo(
    () => eventsInRange(events, range),
    [events, range],
  )
  const hiddenDays = useMemo(
    () =>
      view === "workWeek"
        ? canonicalHiddenDays(
            computeWorkWeekHiddenDays(visibleEvents, new Date(anchorTime)),
          )
        : NO_HIDDEN_DAYS,
    [view, visibleEvents, anchorTime],
  )
  const { slotMinTime, slotMaxTime } = useMemo(
    () => computeSlotWindow(visibleEvents, range),
    [visibleEvents, range],
  )
  const eventInputs = useMemo(() => events.map(toEventInput), [events])

  return { hiddenDays, slotMinTime, slotMaxTime, eventInputs }
}
