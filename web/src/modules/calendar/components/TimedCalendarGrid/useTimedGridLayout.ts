import { useMemo } from "react"
import {
  computeSlotWindow,
  computeWorkWeekHiddenDays,
  eventsInRange,
  viewRange,
} from "../../business/dateHelpers"
import type { TimedViewMode, WorkspaceEvent } from "../../types"
import { toEventInput } from "./fullCalendarConfig"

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
        ? computeWorkWeekHiddenDays(visibleEvents, new Date(anchorTime))
        : [],
    [view, visibleEvents, anchorTime],
  )
  const { slotMinTime, slotMaxTime } = useMemo(
    () => computeSlotWindow(visibleEvents, range),
    [visibleEvents, range],
  )
  const byKey = useMemo(
    () => new Map(events.map((event) => [event.key, event])),
    [events],
  )
  const eventInputs = useMemo(() => events.map(toEventInput), [events])

  return { hiddenDays, slotMinTime, slotMaxTime, byKey, eventInputs }
}
