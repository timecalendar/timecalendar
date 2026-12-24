import type { CalendarRefresh, SyncedCalendar } from "../types"
import { isLater } from "./workspaceView"
import type { WorkspaceWork } from "./workspaceWriter"

// Whether the server still has a calendar, from the dates of what it said. The
// latest answer wins, whichever is saved last.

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
export const mergeVerdicts = (held: Verdicts, next: Verdicts): Verdicts => ({
  ...held,
  ...Object.fromEntries(
    Object.entries(next).filter(([token, { syncedAt }]) =>
      isAsRecent(syncedAt, held[token]?.syncedAt),
    ),
  ),
})

/** The held ones that no `saved` one of the same time or later answers. */
export const stillHeld = (held: Verdicts, saved: Verdicts): Verdicts =>
  Object.fromEntries(
    Object.entries(held).filter(([token, { syncedAt }]) => {
      const verdict = saved[token]
      return !verdict || !isAsRecent(verdict.syncedAt, syncedAt)
    }),
  )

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

export const saveVerdicts =
  (verdicts: Verdicts): WorkspaceWork<void> =>
  async (tx) => {
    for (const row of await tx.all("calendars")) {
      const missingAt = missingSince(row, verdicts)
      if (missingAt !== (row.missingAt ?? null))
        await tx.set("calendars", row.id, { missingAt })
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
