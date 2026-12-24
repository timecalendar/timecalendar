// When the app asks the school's timetable again without the student asking: on
// a return from the background, never on a timer.
//
// One refresh always asks for EVERY calendar the phone holds, whatever started
// it (launch, pull to refresh on Calendar or Home, import, notification). So the
// oldest success of the held calendars is the time of the last refresh, except
// for a calendar added after it, which has no success yet.
//
// This lives in memory only. A cold start always refreshes, so a restart of the
// app has nothing to read back.

/** A return to the app refreshes a timetable at least this old. */
export const REFRESH_AFTER_MS = 15 * 60 * 1000

/** The minimum gap between a failed refresh and the next return that retries. */
export const FOREGROUND_RETRY_COOLDOWN_MS = 5 * 60 * 1000

/** The last refresh that stored events, and the calendars it asked for. */
let lastSuccess: { at: number; calendarIds: ReadonlySet<string> } | null = null
/** When the last refresh failed; null when the last one succeeded. */
let failedAt: number | null = null

/**
 * `calendarIds` are the calendars ASKED FOR, not the ones returned: a calendar
 * the server no longer knows would otherwise look old at every return.
 */
export function recordRefreshSuccess(calendarIds: readonly string[]): void {
  lastSuccess = { at: Date.now(), calendarIds: new Set(calendarIds) }
  failedAt = null
}

export function recordRefreshFailure(): void {
  failedAt = Date.now()
}

export function resetRefreshHistoryForTests(): void {
  lastSuccess = null
  failedAt = null
}

/** Whether a return to the app refreshes the calendars held right now. */
export function isRefreshDue(calendarIds: readonly string[]): boolean {
  if (calendarIds.length === 0) return false
  const now = Date.now()
  // A date in the future (the phone's clock was ahead, then put right) proves
  // nothing: such a failure or success is ignored.
  if (failedAt !== null && failedAt <= now) {
    return now - failedAt >= FOREGROUND_RETRY_COOLDOWN_MS
  }
  const success = lastSuccess
  if (success === null || success.at > now) return true
  if (!calendarIds.every((id) => success.calendarIds.has(id))) return true
  return now - success.at >= REFRESH_AFTER_MS
}
