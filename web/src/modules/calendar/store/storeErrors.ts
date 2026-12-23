/** Why an edit was not saved. */
export type SaveFailure = "full" | "outdated" | "failed"

/** This page's code is older than the database. */
export class OutdatedPageError extends Error {
  override name = "OutdatedPageError"
}

const namesOf = (error: unknown): string[] => {
  if (typeof error !== "object" || error === null) return []
  const { name, inner } = error as { name?: unknown; inner?: unknown }
  // Dexie wraps the browser's own error.
  return [...(typeof name === "string" ? [name] : []), ...namesOf(inner)]
}

export const failureOf = (error: unknown): SaveFailure => {
  const names = namesOf(error)
  if (names.includes("QuotaExceededError")) return "full"
  if (names.includes("OutdatedPageError")) return "outdated"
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
