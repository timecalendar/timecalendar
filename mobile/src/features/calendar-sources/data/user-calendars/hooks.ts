import { db, useLiveQuery, userCalendars } from "@/db"

import { rowToCalendar, type UserCalendar } from "./types"

export interface UserCalendarsSnapshot {
  calendars: UserCalendar[]
  /**
   * The read has settled: answered, OR failed (`error` set). A failed read
   * degrades to "no calendar filter" instead of holding every event snapshot
   * (Home, Calendar, Search, Tasks) in its loading state forever. A consumer
   * that ACTS on an empty list (onboarding, "import a calendar") must also
   * check `error`: a failed read is not a device holding nothing.
   */
  ready: boolean
  error?: Error | undefined
  revision: string
}

export function useUserCalendarsSnapshot(): UserCalendarsSnapshot {
  const { data, error, updatedAt } = useLiveQuery(
    db.select().from(userCalendars),
  )
  const calendars = data.map(rowToCalendar)
  return {
    calendars,
    ready: updatedAt !== undefined || error !== undefined,
    error,
    revision: `${updatedAt?.getTime() ?? (error === undefined ? "pending" : "error")}`,
  }
}

// Reactive read over the seam's useLiveQuery (re-exported from @/db, never a
// direct drizzle-orm import — D4): re-renders consumers when the user_calendars
// table changes. The seam a later "your calendars" / home ship renders; this
// ship ships no list screen (Non-Goal), but the hook is the durable reactive read
// that replaces the ephemeral scanned-source store. Maps live rows → domain,
// memoized so the array identity is stable across renders (the events-seam
// useMemo — ADR 031 — lists `calendars` as a dependency).
export function useUserCalendars(): UserCalendar[] {
  return useUserCalendarsSnapshot().calendars
}

// Whether the reactive read has resolved at least once: useLiveQuery's
// `updatedAt` is undefined until the first query settles. Consumers gate a
// load-sensitive empty state on this so it does not flash (and false-announce)
// before the read arrives.
// Strictly a SUCCESSFUL read: the activity-ownership reconciliation acts on an
// observed empty set, so a failed read must never count as loaded here.
export function useUserCalendarsLoaded(): boolean {
  const { ready, error } = useUserCalendarsSnapshot()
  return ready && error === undefined
}
