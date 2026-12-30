import {
  useMutation,
  useQuery,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query"
import { useEffect } from "react"
import type { ImportFailureReason } from "@timecalendar/client-core/import-recovery"
import { getSchools } from "@/modules/school/data/queries/schools"
import { openWorkspace } from "../../store/calendarStore"
import type { CalendarRefresh } from "../../types"
import {
  findSchoolGroupsFn,
  getSchoolGroupsIcalUrlFn,
  importCalendarFn,
  renameCalendarFn,
  refreshCalendarsFn,
} from "../calendarServerFns"
import { mapSchoolOptions } from "../mappers/schools"

const FIVE_MINUTES = 5 * 60_000

const manualRefetches = new Map<string, number>()

const refreshKeyOf = (queryKey: readonly unknown[]) => JSON.stringify(queryKey)

export const calendarKeys = {
  syncRoot: () => ["calendar-sync"] as const,
  sync: (tokens: readonly string[]) => ["calendar-sync", tokens] as const,
  schools: () => ["schools"] as const,
  schoolGroups: (schoolId: string) => ["school-groups", schoolId] as const,
}

type SyncQueryData = CalendarRefresh & {
  syncedAt: string
}

/** What this tab's requests for the current calendars gave so far. */
export type CalendarSyncHistory = {
  allSyncedAt: string | undefined
  /** Milliseconds since the epoch; 0 unless the latest request failed. */
  failedAt: number
}

const syncHistory = (query: {
  state: { data?: SyncQueryData; status: string; errorUpdatedAt: number }
}): CalendarSyncHistory => ({
  allSyncedAt: query.state.data?.syncedAt,
  // React Query keeps the time of an old failure after a success.
  failedAt: query.state.status === "error" ? query.state.errorUpdatedAt : 0,
})

/**
 * The saved calendars' latest events, refreshed in the background. The page
 * paints from the workspace cache meanwhile, so this never suspends; a failed
 * sync keeps the cache and shows a discreet status instead of a toast.
 */
export function useCalendarSyncQuery(
  tokens: readonly string[],
  refreshesOnReturn: (history: CalendarSyncHistory) => boolean,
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

  const query = useQuery({
    queryKey: activeKey,
    queryFn: async ({ queryKey }): Promise<SyncQueryData> => {
      const isManual = (manualRefetches.get(refreshKeyOf(queryKey)) ?? 0) > 0
      const syncedAt = new Date().toISOString()
      const refresh = await refreshCalendarsFn({
        data: isManual
          ? { tokens: [...tokens] }
          : { tokens: [...tokens], staleWhileRevalidate: true },
      })
      return { ...refresh, syncedAt }
    },
    enabled: tokens.length > 0,
    staleTime: FIVE_MINUTES,
    refetchInterval: 3 * FIVE_MINUTES,
    // "always" skips React Query's own staleness check, which only knows the
    // requests of this tab. A request already running is never doubled.
    refetchOnWindowFocus: (query) =>
      refreshesOnReturn(syncHistory(query)) ? "always" : false,
    retry: 1,
    meta: { silentError: true },
  })

  const refreshNow = async () => {
    if (tokens.length === 0) return query.refetch()
    manualRefetches.set(
      activeKeySignature,
      (manualRefetches.get(activeKeySignature) ?? 0) + 1,
    )
    try {
      return await query.refetch()
    } finally {
      const next = (manualRefetches.get(activeKeySignature) ?? 1) - 1
      if (next <= 0) manualRefetches.delete(activeKeySignature)
      else manualRefetches.set(activeKeySignature, next)
    }
  }

  return { ...query, refreshNow }
}

/**
 * Reads the server's id of the calendar behind a token, from the last refresh.
 * The id of a `SavedCalendar` is one of this browser, that the server ignores.
 */
export function useReadServerCalendarId() {
  const queryClient = useQueryClient()
  return (token: string): string | undefined =>
    queryClient
      .getQueriesData<SyncQueryData>({ queryKey: calendarKeys.syncRoot() })
      .flatMap(([, data]) => data?.calendars ?? [])
      .find(({ calendar }) => calendar.token === token)?.calendar.id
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

export type ImportCalendarInput = {
  url: string
  /** The groups picked in the list of the school, which makes their link. */
  groups?: { schoolId: string; values: string[] }
  name?: string
  schoolId?: string
  /** Why the first link of this import failed, to know what helps. */
  firstFailure?: ImportFailureReason
}

const importCalendar = async ({
  name,
  groups,
  ...input
}: ImportCalendarInput) => {
  const { backend } = await openWorkspace()
  const { url } = groups
    ? await getSchoolGroupsIcalUrlFn({
        data: { schoolId: groups.schoolId, groups: groups.values },
      })
    : input
  // In an account the name is the student's own: others can share this calendar.
  const named = backend.account || !name ? {} : { name }
  return {
    url,
    ...(await importCalendarFn({ data: { ...input, ...named, url } })),
  }
}

/** Imports a link or groups: the token and first events, or why there are none. */
export function useImportCalendarMutation() {
  return useMutation({
    mutationFn: importCalendar,
    // Without network it must fail now, not start once the student is gone.
    networkMode: "always",
    // A link can open somebody's timetable: it is not kept in the cache.
    gcTime: 0,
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
                calendars: cached.calendars.map((entry) =>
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
