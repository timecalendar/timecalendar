import { useEffect, useMemo } from "react"
import {
  type CalendarSyncHistory,
  useCalendarSyncQuery,
} from "../data/queries/calendars"
import { useWorkspaceStore, workspaceActions } from "../store/calendarStore"
import type { WorkspaceState } from "../types"
import { isRefreshDue } from "./calendarFreshness"

/**
 * When the timetable that this page shows was fetched, for each calendar. The
 * date of the calendar itself can be newer: another tab writes it even when its
 * timetable does not fit in the storage.
 */
const shownTimetables = ({
  calendars,
  eventCache,
}: Pick<WorkspaceState, "calendars" | "eventCache">) =>
  calendars.map(({ token }) => ({ lastSyncedAt: eventCache[token]?.syncedAt }))

// The store is read when the event happens, so a success that another tab just
// wrote counts too.
const refreshesOnReturn = (history: CalendarSyncHistory) =>
  isRefreshDue({
    ...history,
    calendars: shownTimetables(useWorkspaceStore.getState()),
  })

/**
 * Refreshes every saved calendar in the background and writes the
 * results to the workspace store; the page keeps painting from the cache
 * meanwhile. Opening the page always asks the server; coming back to the tab
 * does when the timetable is old enough (see `calendarFreshness.ts`).
 */
export function useCalendarSync() {
  const calendars = useWorkspaceStore((state) => state.calendars)
  const eventCache = useWorkspaceStore((state) => state.eventCache)
  const tokens = useMemo(
    // One that the server no longer has can be without a token.
    () => [...new Set(calendars.flatMap((c) => c.token || []))].sort(),
    [calendars],
  )

  const query = useCalendarSyncQuery(tokens, refreshesOnReturn)

  useEffect(() => {
    if (query.data && !query.data.unchanged)
      void workspaceActions.applySyncResults(
        query.data.calendars,
        query.data.syncedAt,
        query.data.missing,
      )
  }, [query.data])

  const unchangedSyncedAt = query.data?.unchanged ? query.data.syncedAt : null
  const lastSyncedAt = useMemo(() => {
    const times = shownTimetables({ calendars, eventCache })
      .map(({ lastSyncedAt: time }) => time)
      .filter((time): time is string => Boolean(time))
    if (unchangedSyncedAt) times.push(unchangedSyncedAt)
    times.sort()
    return times.at(-1) ?? null
  }, [calendars, eventCache, unchangedSyncedAt])

  return {
    hasRemoteCalendars: tokens.length > 0,
    isFetching: query.isFetching,
    isError: query.isError,
    lastSyncedAt,
    refetch: query.refetch,
  }
}
