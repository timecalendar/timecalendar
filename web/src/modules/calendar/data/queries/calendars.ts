import { useMutation, useQuery, useSuspenseQuery } from "@tanstack/react-query"
import { getSchools } from "@/modules/school/data/queries/schools"
import {
  createCalendarFn,
  findSchoolGroupsFn,
  getSchoolGroupsIcalUrlFn,
  getSharedCalendarFn,
  syncCalendarsFn,
} from "../calendarServerFns"
import { mapSchoolOptions } from "../mappers/schools"

const FIVE_MINUTES = 5 * 60_000

export const calendarKeys = {
  sync: (tokens: readonly string[]) => ["calendar-sync", tokens] as const,
  schools: () => ["schools"] as const,
  schoolGroups: (schoolId: string) => ["school-groups", schoolId] as const,
}

/**
 * The saved calendars' latest events, refreshed in the background. The page
 * paints from the workspace cache meanwhile, so this never suspends; a failed
 * sync keeps the cache and shows a discreet status instead of a toast.
 */
export function useCalendarSyncQuery(tokens: readonly string[]) {
  return useQuery({
    queryKey: calendarKeys.sync(tokens),
    queryFn: async () => ({
      results: await syncCalendarsFn({ data: { tokens: [...tokens] } }),
      syncedAt: new Date().toISOString(),
    }),
    enabled: tokens.length > 0,
    staleTime: FIVE_MINUTES,
    refetchInterval: 3 * FIVE_MINUTES,
    refetchOnWindowFocus: true,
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

/** Looks a shared calendar up by token; fails when the link points to none. */
export function useSharedCalendarMutation() {
  return useMutation({
    mutationFn: async (token: string) => {
      const synced = await getSharedCalendarFn({ data: { token } })
      if (!synced) throw new Error("Calendrier introuvable. Vérifiez le lien.")
      return synced
    },
  })
}
