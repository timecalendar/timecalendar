import { useQuery } from "@tanstack/react-query"
import { useEffect, useMemo } from "react"
import { syncCalendarsFn } from "../data/calendarServerFns"
import type { SavedCalendar } from "../types"
import type { WorkspaceStore } from "../store/calendarStore"

const FIVE_MINUTES = 5 * 60_000

/**
 * Refreshes every saved (non-demo) calendar in the background and writes the
 * results to the store; the page keeps painting from the cache meanwhile.
 */
export function useCalendarSync(
  calendars: readonly SavedCalendar[],
  store: WorkspaceStore,
) {
  const tokens = useMemo(
    () =>
      [
        ...new Set(calendars.filter((c) => !c.isDemo).map((c) => c.token)),
      ].sort(),
    [calendars],
  )

  const query = useQuery({
    queryKey: ["calendar-sync", tokens],
    queryFn: async () => ({
      results: await syncCalendarsFn({ data: { tokens } }),
      syncedAt: new Date().toISOString(),
    }),
    enabled: tokens.length > 0,
    staleTime: FIVE_MINUTES,
    refetchInterval: 3 * FIVE_MINUTES,
    refetchOnWindowFocus: true,
    retry: 1,
    meta: { silentError: true },
  })

  useEffect(() => {
    if (query.data)
      store.applySyncResults(query.data.results, query.data.syncedAt)
  }, [query.data, store])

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
