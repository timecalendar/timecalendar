import {
  useMutation,
  useQuery,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query"
import { useEffect } from "react"
import { getSchools } from "@/modules/school/data/queries/schools"
import type { SyncedCalendar } from "../../types"
import {
  createCalendarFn,
  findSchoolGroupsFn,
  getSchoolGroupsIcalUrlFn,
  renameCalendarFn,
  syncCalendarsFn,
} from "../calendarServerFns"
import { mapSchoolOptions } from "../mappers/schools"

const FIVE_MINUTES = 5 * 60_000

export const calendarKeys = {
  syncRoot: () => ["calendar-sync"] as const,
  sync: (tokens: readonly string[]) => ["calendar-sync", tokens] as const,
  schools: () => ["schools"] as const,
  schoolGroups: (schoolId: string) => ["school-groups", schoolId] as const,
}

type SyncQueryData = {
  results: SyncedCalendar[]
  syncedAt: string
}

/** What this tab's requests for the current calendars gave so far. */
export type CalendarSyncHistory = {
  allSyncedAt: string | undefined
  /** Milliseconds since the epoch; 0 when no request failed. */
  failedAt: number
}

/** Decide, at the time of the event, whether it sends a request. */
export type CalendarRefreshRules = {
  onReturn: (history: CalendarSyncHistory) => boolean
  onReconnect: (history: CalendarSyncHistory) => boolean
}

const syncHistory = (query: {
  state: { data?: SyncQueryData; errorUpdatedAt: number }
}): CalendarSyncHistory => ({
  allSyncedAt: query.state.data?.syncedAt,
  failedAt: query.state.errorUpdatedAt,
})

/**
 * The saved calendars' latest events, refreshed in the background. The page
 * paints from the workspace cache meanwhile, so this never suspends; a failed
 * sync keeps the cache and shows a discreet status instead of a toast.
 */
export function useCalendarSyncQuery(
  tokens: readonly string[],
  refreshRules: CalendarRefreshRules,
) {
  const queryClient = useQueryClient()
  const activeKey = calendarKeys.sync(tokens)
  const activeKeySignature = JSON.stringify(activeKey)

  useEffect(() => {
    // Discard any in-flight or cached sync for a previous token set so a late
    // response or a later return to that token set cannot replay stale names.
    const isSuperseded = (query: { queryKey: readonly unknown[] }) =>
      JSON.stringify(query.queryKey) !== activeKeySignature
    void queryClient.cancelQueries({
      queryKey: calendarKeys.syncRoot(),
      predicate: isSuperseded,
    })
    queryClient.removeQueries({
      queryKey: calendarKeys.syncRoot(),
      predicate: isSuperseded,
    })
  }, [queryClient, activeKeySignature])

  return useQuery({
    queryKey: activeKey,
    queryFn: async (): Promise<SyncQueryData> => {
      const syncedAt = new Date().toISOString()
      const results = await syncCalendarsFn({ data: { tokens: [...tokens] } })
      return { results, syncedAt }
    },
    enabled: tokens.length > 0,
    staleTime: FIVE_MINUTES,
    refetchInterval: 3 * FIVE_MINUTES,
    // "always" skips React Query's own staleness check, which only knows the
    // requests of this tab. A request already running is never doubled.
    refetchOnWindowFocus: (query) =>
      refreshRules.onReturn(syncHistory(query)) ? "always" : false,
    refetchOnReconnect: (query) =>
      refreshRules.onReconnect(syncHistory(query)) ? "always" : false,
    retry: 1,
    meta: { silentError: true },
  })
}

/** The visible schools, for the add-calendar dialog. Suspends. */
export function useSchoolOptionsQuery() {
  return useSuspenseQuery({
    queryKey: calendarKeys.schools(),
    queryFn: () => getSchools(),
    select: mapSchoolOptions,
    staleTime: 60 * 60_000,
    // The dialog shows its own error state (and the iCal tab still works).
    meta: { silentError: true },
  })
}

/** A school's group tree; empty when the school has no API listing. Suspends. */
export function useSchoolGroupsQuery(schoolId: string) {
  return useSuspenseQuery({
    queryKey: calendarKeys.schoolGroups(schoolId),
    queryFn: () => findSchoolGroupsFn({ data: { schoolId } }),
    staleTime: 10 * 60_000,
  })
}

export type CreateCalendarInput = {
  url: string
  name?: string
  schoolId?: string
}

/** Creates a calendar from an iCal link; returns its token and first events. */
export function useCreateCalendarMutation() {
  return useMutation({
    mutationFn: (data: CreateCalendarInput) => createCalendarFn({ data }),
  })
}

export type ImportSchoolGroupsInput = {
  schoolId: string
  groups: string[]
  name: string
}

/** Creates a calendar from a school's groups (their iCal link, then the calendar). */
export function useImportSchoolGroupsMutation() {
  return useMutation({
    mutationFn: async ({ schoolId, groups, name }: ImportSchoolGroupsInput) => {
      const { url } = await getSchoolGroupsIcalUrlFn({
        data: { schoolId, groups },
      })
      return createCalendarFn({ data: { url, name, schoolId } })
    },
  })
}

export type RenameCalendarInput = {
  token: string
  name: string
}

/** Renames a calendar on the backend and keeps cached sync metadata in step. */
export function useRenameCalendarMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    // Always attempt the request even if the browser reports offline so a
    // failed save surfaces the inline error instead of pausing the sheet open.
    networkMode: "always",
    mutationFn: (data: RenameCalendarInput) => renameCalendarFn({ data }),
    onSuccess: async ({ name }, { token }) => {
      // Cancel any sync that started before this rename committed so a late
      // response carrying the previous name cannot overwrite the cache.
      await queryClient.cancelQueries({ queryKey: calendarKeys.syncRoot() })
      queryClient.setQueriesData<SyncQueryData>(
        { queryKey: calendarKeys.syncRoot() },
        (cached) =>
          cached
            ? {
                ...cached,
                results: cached.results.map((entry) =>
                  entry.calendar.token === token
                    ? { ...entry, calendar: { ...entry.calendar, name } }
                    : entry,
                ),
              }
            : cached,
      )
      void queryClient.invalidateQueries({ queryKey: calendarKeys.syncRoot() })
    },
  })
}
