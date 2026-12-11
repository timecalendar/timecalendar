import { useSuspenseQuery } from "@tanstack/react-query"
import { getSharedCalendarFn } from "@/modules/calendar/data/calendarServerFns"

const FIVE_MINUTES = 5 * 60_000

export const publicCalendarKeys = {
  detail: (token: string) => ["public-calendar", token] as const,
}

/**
 * The shared calendar behind a `/c/<token>` link (`synced` is null when the
 * link points to no calendar). The token travels in a POST body, never in a
 * query string, and stays in memory only. Suspends; a failure reaches the
 * page's error boundary.
 */
export function usePublicCalendarQuery(token: string) {
  return useSuspenseQuery({
    queryKey: publicCalendarKeys.detail(token),
    queryFn: async () => ({
      synced: await getSharedCalendarFn({ data: { token } }),
      syncedAt: new Date().toISOString(),
    }),
    staleTime: FIVE_MINUTES,
    refetchInterval: 3 * FIVE_MINUTES,
    refetchOnWindowFocus: true,
    retry: 1,
    // The page shows its own error state; no global toast.
    meta: { silentError: true },
  })
}
