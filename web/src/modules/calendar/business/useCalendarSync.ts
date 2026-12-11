import { useEffect, useMemo } from "react"
import { useCalendarSyncQuery } from "../data/queries/calendars"
import { useWorkspaceActions, useWorkspaceStore } from "../store/calendarStore"

/**
 * Refreshes every saved calendar in the background and writes the
 * results to the workspace store; the page keeps painting from the cache
 * meanwhile.
 */
export function useCalendarSync() {
  const calendars = useWorkspaceStore((state) => state.calendars)
  const { applySyncResults } = useWorkspaceActions()
  const tokens = useMemo(
    () => [...new Set(calendars.map((c) => c.token))].sort(),
    [calendars],
  )

  const query = useCalendarSyncQuery(tokens)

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
