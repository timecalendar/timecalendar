import type { SavedCalendar } from "../types"

// When the page asks the school's timetable again without the student asking:
// on a return to the tab, and when the network comes back.

/** A return to the tab refreshes a timetable at least this old. */
export const REFRESH_AFTER_MS = 15 * 60_000

/** The minimum gap between a failed refresh and the next return that retries. */
export const RETRY_AFTER_MS = 5 * 60_000

const toPastTime = (instant: string | undefined, now: number): number => {
  const time = instant ? Date.parse(instant) : Number.NaN
  // A date in the future (the device clock moved back) proves nothing.
  return Number.isFinite(time) && time <= now ? time : 0
}

export type RefreshHistory = {
  /**
   * The saved calendars. Each one carries the time of its own last success, so
   * a success of one calendar (an import) never makes the others look fresh.
   * Every tab reads and writes these times, whatever started the refresh.
   */
  calendars: readonly Pick<SavedCalendar, "lastSyncedAt">[]
  /**
   * The last success of a request for all of them, in this tab. It covers a
   * calendar the server no longer returns, whose own time never moves.
   */
  allSyncedAt: string | undefined
  /** When the last request of this tab failed; 0 when none did. */
  failedAt: number
}

const lastSuccessTime = (
  { calendars, allSyncedAt }: RefreshHistory,
  now: number,
) =>
  Math.max(
    toPastTime(allSyncedAt, now),
    Math.min(...calendars.map((c) => toPastTime(c.lastSyncedAt, now))),
  )

/** Whether a return to the tab refreshes the timetable. */
export function isRefreshDue(history: RefreshHistory, now = Date.now()) {
  if (history.calendars.length === 0) return false
  const succeededAt = lastSuccessTime(history, now)
  return history.failedAt > succeededAt
    ? now - history.failedAt >= RETRY_AFTER_MS
    : now - succeededAt >= REFRESH_AFTER_MS
}

/**
 * Whether the return of the network refreshes the timetable. A failed refresh
 * is retried at once: the missing network is the likely reason it failed.
 */
export function isRefreshDueOnReconnect(
  history: RefreshHistory,
  now = Date.now(),
) {
  if (history.calendars.length === 0) return false
  return (
    history.failedAt > lastSuccessTime(history, now) ||
    isRefreshDue(history, now)
  )
}
