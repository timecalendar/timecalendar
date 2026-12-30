import {
  type QueryClient,
  useMutation,
  useQuery,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query"
import { useCallback, useEffect, useRef } from "react"
import type { ImportFailureReason } from "@timecalendar/client-core/import-recovery"
import { getSchools } from "@/modules/school/data/queries/schools"
import { openWorkspace, useWorkspaceStore } from "../../store/calendarStore"
import type { CalendarRefresh, SchoolGroup } from "../../types"
import type { SyncMode } from "../calendarSchemas"
import {
  findSchoolGroupsRawFn,
  getSchoolGroupsIcalUrlFn,
  importCalendarFn,
  renameCalendarFn,
  refreshCalendarsRawFn,
} from "../calendarServerFns"
import { parseCalendarRefresh } from "../mappers/calendarRefresh"
import { mapSchoolGroups, mapSchoolOptions } from "../mappers/schools"

const FIVE_MINUTES = 5 * 60_000

/** Delay before polling the server's cache after an SWR response flagged `X-Sync-Revalidating: 1`. */
export const REVALIDATION_FOLLOWUP_DELAY_MS = 2_500

/** Hard cap on `cache-only` follow-up reads per SWR cycle so polling always terminates. */
export const MAX_REVALIDATION_FOLLOWUP_ATTEMPTS = 2

const manualRefetches = new Map<string, number>()
const cacheOnlyFollowups = new Map<string, number>()

const refreshKeyOf = (queryKey: readonly unknown[]) => JSON.stringify(queryKey)

export const calendarKeys = {
  syncRoot: () => ["calendar-sync"] as const,
  sync: (tokens: readonly string[]) => ["calendar-sync", tokens] as const,
  schools: () => ["schools"] as const,
  schoolGroups: (schoolId: string) => ["school-groups", schoolId] as const,
}

export type SyncQueryData = CalendarRefresh & {
  syncedAt: string
  /** Server ETag for this response; only becomes reusable after workspace apply succeeds. */
  responseEtag?: string
  unchanged?: boolean
  /** True while the server returned cached data and a bounded follow-up has not yet finished. */
  revalidating?: boolean
  /** Number of `cache-only` follow-up reads completed in the current SWR cycle. */
  followupAttempt?: number
}

type AppliedSyncEtag = {
  etag: string
  appliedAt: string
  calendars: readonly { id: string; token: string }[]
  missing: readonly { id: string; token: string }[]
}

const appliedSyncEtags = new WeakMap<
  QueryClient,
  Map<string, AppliedSyncEtag>
>()

const tokensSignature = (tokens: readonly string[]) => JSON.stringify(tokens)

const getClientEtagMap = (queryClient: QueryClient) => {
  let map = appliedSyncEtags.get(queryClient)
  if (!map) {
    map = new Map()
    appliedSyncEtags.set(queryClient, map)
  }
  return map
}

/**
 * Records an ETag ONLY after `applySyncResults` has committed `data` to the
 * workspace store, binding it to the applied calendar IDs and timestamp.
 */
export function recordAppliedSyncEtag(
  queryClient: QueryClient,
  tokens: readonly string[],
  data: SyncQueryData,
): void {
  const key = tokensSignature(tokens)
  if (
    !data.responseEtag ||
    queryClient.getQueryData<SyncQueryData>(calendarKeys.sync(tokens)) !== data
  ) {
    return
  }
  const { calendars } = useWorkspaceStore.getState()
  const byToken = new Map(
    calendars.map((calendar) => [calendar.token, calendar]),
  )
  const appliedCalendars: { id: string; token: string }[] = []
  for (const { calendar } of data.calendars) {
    const saved = byToken.get(calendar.token)
    if (!saved) {
      clearAppliedSyncEtag(queryClient, tokens)
      return
    }
    appliedCalendars.push({ id: saved.id, token: saved.token })
  }
  const appliedMissing: { id: string; token: string }[] = []
  for (const token of data.missing) {
    const saved = byToken.get(token)
    if (!saved) {
      clearAppliedSyncEtag(queryClient, tokens)
      return
    }
    appliedMissing.push({ id: saved.id, token: saved.token })
  }
  // Only cache an ETag when every requested token is accounted for (present in
  // calendars or missing); an unsaved server calendar must keep fetching full.
  const covered = new Set([
    ...appliedCalendars.map((entry) => entry.token),
    ...appliedMissing.map((entry) => entry.token),
  ])
  if (!tokens.every((token) => covered.has(token))) {
    clearAppliedSyncEtag(queryClient, tokens)
    return
  }
  getClientEtagMap(queryClient).set(key, {
    etag: data.responseEtag,
    appliedAt: data.syncedAt,
    calendars: appliedCalendars,
    missing: appliedMissing,
  })
}

export function clearAppliedSyncEtag(
  queryClient: QueryClient,
  tokens: readonly string[],
): void {
  appliedSyncEtags.get(queryClient)?.delete(tokensSignature(tokens))
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)

const readReusableAppliedEtag = (
  queryClient: QueryClient,
  tokens: readonly string[],
  previous: SyncQueryData | undefined,
): AppliedSyncEtag | undefined => {
  if (!previous) return undefined
  const key = tokensSignature(tokens)
  const map = appliedSyncEtags.get(queryClient)
  const entry = map?.get(key)
  if (!entry) return undefined

  const { calendars, eventCache } = useWorkspaceStore.getState()
  const byToken = new Map(
    calendars.map((calendar) => [calendar.token, calendar]),
  )

  const matchesApplied =
    entry.calendars.every(({ id, token }) => {
      const saved = byToken.get(token)
      return (
        saved !== undefined &&
        saved.id === id &&
        !saved.missingAt &&
        saved.lastSyncedAt === entry.appliedAt &&
        eventCache[token]?.syncedAt === entry.appliedAt
      )
    }) &&
    entry.missing.every(({ id, token }) => {
      const saved = byToken.get(token)
      return saved !== undefined && saved.id === id && Boolean(saved.missingAt)
    })

  if (!matchesApplied) {
    map?.delete(key)
    return undefined
  }
  return entry
}

/** What this tab's requests for the current calendars gave so far. */
export type CalendarSyncHistory = {
  allSyncedAt: string | undefined
  /** Milliseconds since the epoch; 0 unless the latest request failed. */
  failedAt: number
  /** True while a stale SWR response has not yet completed its bounded follow-up. */
  revalidating?: boolean
}

const syncHistory = (query: {
  state: { data?: SyncQueryData; status: string; errorUpdatedAt: number }
}): CalendarSyncHistory => ({
  allSyncedAt: query.state.data?.syncedAt,
  // React Query keeps the time of an old failure after a success.
  failedAt: query.state.status === "error" ? query.state.errorUpdatedAt : 0,
  revalidating: query.state.data?.revalidating === true,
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
  const activeTokensSignature = tokensSignature(tokens)
  const activeKeyRef = useRef(activeKey)
  const followupTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const firedFollowupForDataRef = useRef<SyncQueryData | null>(null)

  const clearPendingFollowup = useCallback(() => {
    if (followupTimerRef.current !== null) {
      clearTimeout(followupTimerRef.current)
      followupTimerRef.current = null
    }
  }, [])

  useEffect(() => {
    clearPendingFollowup()
    firedFollowupForDataRef.current = null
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
    const etagMap = appliedSyncEtags.get(queryClient)
    if (etagMap) {
      for (const key of etagMap.keys()) {
        if (key !== activeTokensSignature) etagMap.delete(key)
      }
    }
  }, [
    queryClient,
    activeKeySignature,
    activeTokensSignature,
    clearPendingFollowup,
  ])

  const query = useQuery({
    queryKey: activeKey,
    queryFn: async ({ queryKey, client }): Promise<SyncQueryData> => {
      const keySig = refreshKeyOf(queryKey)
      const isManual = (manualRefetches.get(keySig) ?? 0) > 0
      const cacheOnlyAttempt = isManual
        ? 0
        : (cacheOnlyFollowups.get(keySig) ?? 0)
      const mode: SyncMode | undefined = isManual
        ? undefined
        : cacheOnlyAttempt > 0
          ? "cache-only"
          : "swr"
      const syncedAt = new Date().toISOString()
      const previous = client.getQueryData<SyncQueryData>(queryKey)
      const reusable = readReusableAppliedEtag(client, tokens, previous)
      const etag = reusable?.etag
      const answer = await refreshCalendarsRawFn({
        data: {
          tokens: [...tokens],
          ...(etag ? { etag } : {}),
          ...(mode ? { mode } : {}),
        },
      })
      if (answer instanceof Response) {
        const responseEtag = answer.headers.get("etag") ?? undefined
        const responseRevalidating =
          answer.headers.get("x-sync-revalidating") === "1"
        // Keep `revalidating: true` whenever the server still reports an active
        // background refresh so stopping bounded follow-ups never locks out a
        // subsequent foreground return for 15 minutes.
        const stillRevalidating = !isManual && responseRevalidating
        const isNotModified = answer.status === 304
        const payload: unknown = isNotModified ? null : await answer.json()
        if (
          isNotModified ||
          (isRecord(payload) && payload.unchanged === true)
        ) {
          if (!previous || !reusable)
            throw new Error("Unexpected 304 without cached timetable")
          if (responseEtag && responseEtag !== reusable.etag) {
            reusable.etag = responseEtag
          }
          return {
            ...previous,
            syncedAt,
            unchanged: true,
            responseEtag: responseEtag ?? reusable.etag,
            revalidating: stillRevalidating,
            followupAttempt: cacheOnlyAttempt,
          }
        }
        // A fresh 200 supersedes any previously applied ETag until applied.
        clearAppliedSyncEtag(client, tokens)
        const refresh = parseCalendarRefresh(payload, tokens)
        return {
          ...refresh,
          syncedAt,
          unchanged: false,
          ...(responseEtag ? { responseEtag } : {}),
          revalidating: stillRevalidating,
          followupAttempt: cacheOnlyAttempt,
        }
      }
      clearAppliedSyncEtag(client, tokens)
      return {
        ...(answer as CalendarRefresh),
        syncedAt,
        unchanged: false,
        revalidating: false,
        followupAttempt: 0,
      }
    },
    enabled: tokens.length > 0,
    staleTime: FIVE_MINUTES,
    refetchInterval: 3 * FIVE_MINUTES,
    // "always" skips React Query's own staleness check, which only knows the
    // requests of this tab. A request already running is never doubled.
    refetchOnWindowFocus: (query) =>
      refreshesOnReturn(syncHistory(query)) ? "always" : false,
    retry: (failureCount) =>
      (cacheOnlyFollowups.get(activeKeySignature) ?? 0) === 0 &&
      failureCount < 1,
    meta: { silentError: true },
  })

  const refetchRef = useRef(query.refetch)
  useEffect(() => {
    refetchRef.current = query.refetch
    activeKeyRef.current = activeKey
  }, [query.refetch, activeKey])

  useEffect(() => {
    const data = query.data
    if (
      tokens.length === 0 ||
      query.isError ||
      !data?.revalidating ||
      firedFollowupForDataRef.current === data
    ) {
      return
    }
    const nextAttempt = (data.followupAttempt ?? 0) + 1
    if (nextAttempt > MAX_REVALIDATION_FOLLOWUP_ATTEMPTS) return

    clearPendingFollowup()
    const timer = setTimeout(() => {
      if (followupTimerRef.current !== timer) return
      followupTimerRef.current = null
      firedFollowupForDataRef.current = data
      if (
        queryClient.isFetching({ queryKey: activeKeyRef.current }) > 0 ||
        (manualRefetches.get(activeKeySignature) ?? 0) > 0
      ) {
        return
      }
      cacheOnlyFollowups.set(activeKeySignature, nextAttempt)
      void refetchRef.current().finally(() => {
        if (cacheOnlyFollowups.get(activeKeySignature) === nextAttempt) {
          cacheOnlyFollowups.delete(activeKeySignature)
        }
      })
    }, REVALIDATION_FOLLOWUP_DELAY_MS)
    followupTimerRef.current = timer

    return () => {
      if (followupTimerRef.current === timer) {
        clearTimeout(timer)
        followupTimerRef.current = null
      }
    }
  }, [
    query.data,
    query.isError,
    queryClient,
    activeKeySignature,
    tokens.length,
    clearPendingFollowup,
  ])

  const refreshNow = async () => {
    clearPendingFollowup()
    cacheOnlyFollowups.delete(activeKeySignature)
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
    queryFn: async (): Promise<SchoolGroup[]> => {
      const answer = await findSchoolGroupsRawFn({ data: { schoolId } })
      if (!(answer instanceof Response)) return answer
      const payload: unknown = await answer.json()
      return mapSchoolGroups(isRecord(payload) ? payload.groups : undefined)
    },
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
      appliedSyncEtags.delete(queryClient)
      queryClient.setQueriesData<SyncQueryData>(
        { queryKey: calendarKeys.syncRoot() },
        (cached) =>
          cached
            ? {
                ...cached,
                responseEtag: undefined,
                unchanged: false,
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
