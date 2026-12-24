import { db, userCalendars } from "@/db"
import type { CalendarSyncOutcome } from "@/features/calendar/data"
import { recordUnknownError } from "@/firebase"

// The account gives the calendars, the school gives their classes. The rest needs
// nothing here: the widgets, the reminders and the registration for alerts read the
// tables that a page changes.

/** Synchronous: a read that waits would see what the sync has just written. */
const readCalendars = (): ReadonlySet<string> =>
  new Set(
    db
      .select({ id: userCalendars.id })
      .from(userCalendars)
      .all()
      .map(({ id }) => id),
  )

/** What asking the school gave, null when no new calendar arrived. */
export type Arrivals = Promise<CalendarSyncOutcome | null>

/**
 * Called before the account can bring calendars: a sync, or a joining. The function
 * returned is called after, and asks the school once for the classes when this phone
 * did not hold one of the calendars.
 */
export function watchArrivals(
  refresh: () => Promise<CalendarSyncOutcome>,
): () => Arrivals {
  const before = readCalendars()
  return async () => {
    try {
      const hasNew = [...readCalendars()].some((id) => !before.has(id))
      return hasNew ? await refresh() : null
    } catch (error) {
      recordUnknownError(error, "sync/arrivals")
      return { status: "failed", reason: "remote-read" }
    }
  }
}

let joined: Arrivals | null = null

export function setJoinedClasses(next: Arrivals): void {
  joined = next
}

/** The classes of the last joining, for its last page. */
export const getJoinedClasses = (): Arrivals | null => joined
