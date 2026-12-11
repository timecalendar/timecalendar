import { useQuery } from "@tanstack/react-query"
import { syncCalendarsFn } from "@/modules/calendar/data/calendarServerFns"
import type { SyncedCalendar } from "@/modules/calendar/types"

const FIVE_MINUTES = 5 * 60_000

/** Messages of the server function that mean "no calendar behind this link". */
const NOT_FOUND_MESSAGES = new Set([
  "Calendrier introuvable.",
  "Invalid calendar tokens",
])

const isNotFound = (error: unknown) =>
  error instanceof Error && NOT_FOUND_MESSAGES.has(error.message)

/** A sync failure, without the backend's wording (nor the token). */
export class PublicCalendarError extends Error {
  constructor() {
    super("Le calendrier partagé n’a pas pu être chargé.")
    this.name = "PublicCalendarError"
  }
}

export type PublicCalendarResult = {
  /** Null when the link points to no calendar (unknown or expired). */
  synced: SyncedCalendar | null
  syncedAt: string
}

/**
 * The shared calendar behind a `/c/<token>` link, fetched through the sync
 * server function: the token travels in a POST body, never in a query string,
 * and stays in memory only.
 */
export function usePublicCalendar(token: string | null) {
  return useQuery({
    queryKey: ["public-calendar", token],
    enabled: token !== null,
    queryFn: async (): Promise<PublicCalendarResult> => {
      const syncedAt = new Date().toISOString()
      if (!token) return { synced: null, syncedAt }
      try {
        const results = await syncCalendarsFn({ data: { tokens: [token] } })
        return {
          synced:
            results.find((result) => result.calendar.token === token) ?? null,
          syncedAt,
        }
      } catch (error) {
        if (isNotFound(error)) return { synced: null, syncedAt }
        throw new PublicCalendarError()
      }
    },
    staleTime: FIVE_MINUTES,
    refetchInterval: 3 * FIVE_MINUTES,
    refetchOnWindowFocus: true,
    retry: 1,
    // The page shows its own error state; no global toast.
    meta: { silentError: true },
  })
}
