import { useQueryClient } from "@tanstack/react-query"
import { useEffect, useMemo } from "react"
import {
  type CalendarSyncHistory,
  clearAppliedSyncEtag,
  recordAppliedSyncEtag,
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
// wrote counts too. A stale-while-revalidate response whose follow-up has not
// finished never locks out foreground refreshes for 15 minutes.
const refreshesOnReturn = (history: CalendarSyncHistory) =>
  Boolean(history.revalidating) ||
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
  const queryClient = useQueryClient()
  const calendars = useWorkspaceStore((state) => state.calendars)
  const eventCache = useWorkspaceStore((state) => state.eventCache)
  // One that the server no longer has can be without a token. Stabilize the
  // array reference by value so calendar metadata updates (e.g. `lastSyncedAt`)
  // do not re-trigger the apply effect or cancel its completion handler.
  const tokensKey = [...new Set(calendars.flatMap((c) => c.token || []))]
    .sort()
    .join("\0")
  const tokens = useMemo(
    () => (tokensKey ? tokensKey.split("\0") : []),
    [tokensKey],
  )

  const query = useCalendarSyncQuery(tokens, refreshesOnReturn)

  useEffect(() => {
    const data = query.data
    if (!data || data.unchanged) return
    let cancelled = false
    void workspaceActions
      .applySyncResults(data.calendars, data.syncedAt, data.missing)
      .then((applied) => {
        if (cancelled) return
        if (applied && data.responseEtag) {
          recordAppliedSyncEtag(queryClient, tokens, data)
        } else {
          clearAppliedSyncEtag(queryClient, tokens)
        }
      })
    return () => {
      cancelled = true
    }
  }, [query.data, queryClient, tokens])

  const unchangedSyncedAt =
    query.data?.unchanged && !query.data.revalidating
      ? query.data.syncedAt
      : null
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
    refetch: query.refreshNow,
  }
}
