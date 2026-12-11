import { startOfDay } from "date-fns"
import { useCallback, useMemo, useState } from "react"
import type { CalendarViewMode, WorkspaceEvent } from "../types"
import { formatToolbarTitle, shiftAnchor } from "./dateHelpers"

export type TimetableNavigation = {
  /** The day the visible period is built around. */
  anchor: Date
  /** The view the grid renders: phones show one day instead of a week. */
  timelineView: CalendarViewMode
  /** The toolbar title for the visible period. */
  title: string
  goTo: (date: Date) => void
  previous: () => void
  next: () => void
  today: () => void
}

/** The visible period of a timetable and the moves between periods. */
export function useTimetableNavigation({
  events,
  view,
  mobile,
  initialAnchor = () => startOfDay(new Date()),
}: {
  events: readonly WorkspaceEvent[]
  view: CalendarViewMode
  mobile: boolean
  initialAnchor?: () => Date
}): TimetableNavigation {
  const [anchor, setAnchor] = useState(initialAnchor)
  const timelineView: CalendarViewMode =
    mobile && view !== "agenda" ? "day" : view
  const title = useMemo(
    () => formatToolbarTitle(view, anchor, events, mobile),
    [view, anchor, events, mobile],
  )
  const goTo = useCallback((date: Date) => setAnchor(startOfDay(date)), [])
  const shift = (direction: -1 | 1) =>
    setAnchor((current) => shiftAnchor(timelineView, current, direction))

  return {
    anchor,
    timelineView,
    title,
    goTo,
    previous: () => shift(-1),
    next: () => shift(1),
    today: () => goTo(new Date()),
  }
}
