/** Why an edit was not saved. */
export type SaveFailure = "full" | "outdated" | "failed"

/** This page's code is older than the database. */
export class OutdatedPageError extends Error {
  override name = "OutdatedPageError"
}

/**
 * The calendar of this edit is no longer the one of this browser: another page
 * signed in or out. The edit belongs to no other calendar.
 */
export class ClosedCalendarError extends Error {
  override name = "ClosedCalendarError"
}

/**
 * An edit made before the student said what to do with the calendar shown. The
 * timetables are refreshed meanwhile all the same: the next refresh saves them.
 */
export class NotJoinedError extends Error {
  override name = "NotJoinedError"
}

const namesOf = (error: unknown): string[] => {
  if (typeof error !== "object" || error === null) return []
  // Dexie wraps the browser's own errors.
  const { name, inner, failures } = error as {
    name?: unknown
    inner?: unknown
    failures?: unknown[]
  }
  return [
    ...(typeof name === "string" ? [name] : []),
    ...namesOf(inner ?? failures?.[0]),
  ]
}

export const failureOf = (error: unknown): SaveFailure => {
  const names = namesOf(error)
  if (names.includes("QuotaExceededError")) return "full"
  if (
    names.includes("OutdatedPageError") ||
    names.includes("ClosedCalendarError")
  )
    return "outdated"
  return "failed"
}

/**
 * Reports a store failure by the names of its errors only. Their messages can
 * quote a row, and a row holds a student's titles, notes and links.
 */
export function reportStoreError(operation: string, error: unknown) {
  const names = namesOf(error).join(" < ") || typeof error
  console.error(`[calendar store] ${operation}: ${names}`)
}
