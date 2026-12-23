import { useEffect, useMemo } from "react"
import {
  type CalendarRefreshRules,
  useCalendarSyncQuery,
} from "../data/queries/calendars"
import { useWorkspaceActions, useWorkspaceStore } from "../store/calendarStore"
import { isRefreshDue, isRefreshDueOnReconnect } from "./calendarFreshness"

// The store is read when the event happens, so a success that another tab just
// wrote counts too.
const REFRESH_RULES: CalendarRefreshRules = {
  onReturn: (history) =>
    isRefreshDue({
      ...history,
      calendars: useWorkspaceStore.getState().calendars,
    }),
  onReconnect: (history) =>
    isRefreshDueOnReconnect({
      ...history,
      calendars: useWorkspaceStore.getState().calendars,
    }),
}

/**
 * Refreshes every saved calendar in the background and writes the
 * results to the workspace store; the page keeps painting from the cache
 * meanwhile. Opening the page always asks the server; coming back to the tab
 * does when the timetable is old enough (see `calendarFreshness.ts`).
 */
export function useCalendarSync() {
  const calendars = useWorkspaceStore((state) => state.calendars)
  const { applySyncResults } = useWorkspaceActions()
  const tokens = useMemo(
    () => [...new Set(calendars.map((c) => c.token))].sort(),
    [calendars],
  )

  const query = useCalendarSyncQuery(tokens, REFRESH_RULES)

  useEffect(() => {
    if (query.data) applySyncResults(query.data.results, query.data.syncedAt)
  }, [query.data, applySyncResults])

  const lastSyncedAt = useMemo(() => {
    const times = calendars
      .map((calendar) => calendar.lastSyncedAt)
      .filter((time): time is string => Boolean(time))
      .sort()
    return times.at(-1) ?? null
  }, [calendars])

  return {
    hasRemoteCalendars: tokens.length > 0,
    isFetching: query.isFetching,
    isError: query.isError,
    lastSyncedAt,
    refetch: query.refetch,
  }
}
