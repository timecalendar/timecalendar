import { useCallback, useMemo } from "react"
import { useShallow } from "zustand/react/shallow"
import { useWorkspaceStore } from "../store/calendarStore"
import { DEFAULT_CALENDAR_NAME } from "../store/workspaceReducers"
import type { SavedCalendar } from "../types"
import {
  applyWorkspaceOverrides,
  collectDistinctSubjects,
  mergeVisibleEvents,
} from "./workspaceEvents"

/**
 * The courses of the visible calendars (their cached events), restyled by the
 * student's subject rules.
 */
export function useWorkspaceEvents() {
  const { calendars, eventCache, subjects, examOverrides } = useWorkspaceStore(
    useShallow((state) => ({
      calendars: state.calendars,
      eventCache: state.eventCache,
      subjects: state.subjects,
      examOverrides: state.examOverrides,
    })),
  )
  const eventsFor = useCallback(
    (calendar: SavedCalendar) => eventCache[calendar.token]?.events ?? [],
    [eventCache],
  )

  const rawEvents = useMemo(
    () => mergeVisibleEvents(calendars, eventsFor),
    [calendars, eventsFor],
  )
  const events = useMemo(
    () => applyWorkspaceOverrides(rawEvents, subjects, examOverrides),
    [rawEvents, subjects, examOverrides],
  )
  const distinctSubjects = useMemo(
    () => collectDistinctSubjects(rawEvents, subjects, examOverrides),
    [rawEvents, subjects, examOverrides],
  )

  const visibleCalendars = calendars.filter((calendar) => calendar.visible)
  const workspaceName =
    visibleCalendars.length === 1
      ? visibleCalendars[0]!.name
      : DEFAULT_CALENDAR_NAME

  return {
    calendars,
    events,
    distinctSubjects,
    workspaceName,
    /** Several calendars are shown: events name their calendar. */
    showCalendarNames: visibleCalendars.length > 1,
  }
}
