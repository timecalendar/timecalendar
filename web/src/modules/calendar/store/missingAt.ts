import type { CalendarRefresh, SyncedCalendar } from "../types"
import { isLater } from "./workspaceView"
import type { WorkspaceWork } from "./workspaceWriter"

// Whether the server still has a calendar, from the dates of what it said. The
// latest answer wins, whichever is saved last.

/**
 * What a full storage may let go: the server sends the other timetables again.
 * Not those of a missing calendar, nor the last classes of a replaced one.
 */
export function canComeAgain(calendars: readonly Dated[]) {
  const missing = new Set(
    calendars.filter(({ missingAt }) => missingAt).map(({ token }) => token),
  )
  return ({ token, ofReplaced }: { token: string; ofReplaced?: boolean }) =>
    !ofReplaced && !missing.has(token)
}

/** An answer of the server on the saved calendars, dated when it was asked. */
export type Refresh = CalendarRefresh & { syncedAt: string }

/** What an answer says of one calendar. */
type Verdict = { syncedAt: string; missing: boolean }
/** By token. */
export type Verdicts = Readonly<Record<string, Verdict>>

type Dated = {
  token: string
  missingAt?: string | null
  lastSyncedAt?: string
}

const isAsRecent = (date: string, other: string | null | undefined) =>
  !other || isLater(date, other)

export const verdictsOf = (refresh: Refresh): Verdicts => {
  const { calendars, missing, syncedAt } = refresh
  const verdicts: Record<string, Verdict> = {}
  for (const { calendar } of calendars)
    verdicts[calendar.token] = { syncedAt, missing: false }
  for (const token of missing) verdicts[token] = { syncedAt, missing: true }
  return verdicts
}

/** Both, and the latest one on each calendar. */
export const mergeVerdicts = (heard: Verdicts, next: Verdicts): Verdicts => ({
  ...heard,
  ...Object.fromEntries(
    Object.entries(next).filter(([token, { syncedAt }]) =>
      isAsRecent(syncedAt, heard[token]?.syncedAt),
    ),
  ),
})

/** Since when a calendar is missing, once this is known too; null when it is not. */
export function missingSince(
  calendar: Dated,
  verdicts: Verdicts,
): string | null {
  const missingAt = calendar.missingAt ?? null
  const verdict = verdicts[calendar.token]
  if (!verdict || !isAsRecent(verdict.syncedAt, missingAt)) return missingAt
  if (!verdict.missing) return null
  return isAsRecent(verdict.syncedAt, calendar.lastSyncedAt)
    ? verdict.syncedAt
    : missingAt
}

/**
 * Saves which calendars are missing. That one is found is saved with its classes
 * only (`applySyncResults`): alone, an older answer could then empty it.
 */
export const saveMissing =
  (verdicts: Verdicts): WorkspaceWork<void> =>
  async (tx) => {
    if (!Object.values(verdicts).some(({ missing }) => missing)) return
    for (const row of await tx.all("calendars")) {
      if (!verdicts[row.token]?.missing) continue
      const missingAt = missingSince(row, verdicts)
      if (missingAt) await tx.set("calendars", row.id, { missingAt })
    }
  }

export const withVerdicts = <C extends Dated & { missingAt?: string }>(
  calendars: readonly C[],
  verdicts: Verdicts,
): C[] =>
  calendars.map((calendar) => {
    const { missingAt: _, ...rest } = calendar
    const since = missingSince(calendar, verdicts)
    return (since ? { ...rest, missingAt: since } : rest) as C
  })

/**
 * The timetables of a refresh that are news: one asked for before the server said
 * that it no longer has the calendar would replace the only classes left.
 */
export const newsOf = (
  { calendars: results, syncedAt }: Refresh,
  calendars: readonly Dated[],
): SyncedCalendar[] =>
  results.filter(({ calendar }) =>
    calendars.some(
      ({ token, missingAt }) =>
        token === calendar.token && isAsRecent(syncedAt, missingAt),
    ),
  )
