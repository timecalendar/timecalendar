import {
  getString,
  isStringArray,
  remove,
  setString,
  STORAGE_KEYS,
  useParsedStoredString,
} from "@/storage"

// Recent searches: the last few submitted queries, newest first, persisted in
// MMKV through the @/storage seam as one JSON string array. Backend-bound (a
// query names another environment's courses), so an environment reset clears
// it. Reads are total: a missing or malformed value is the empty list.

export const MAX_RECENT_SEARCHES = 5
/** Longer input is not a query worth recalling (a pasted paragraph). */
const MAX_QUERY_LENGTH = 80

const KEY = STORAGE_KEYS.recentSearches

function foldKey(query: string): string {
  return query.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
}

/** Total parser: anything but a JSON string array reads as no history. */
export function parseRecentSearches(raw: string | undefined): string[] {
  if (raw === undefined) return []
  try {
    const parsed: unknown = JSON.parse(raw)
    return isStringArray(parsed)
      ? parsed
          .flatMap((query) => {
            const trimmed = query.trim()
            return trimmed.length > 0 ? [trimmed] : []
          })
          .slice(0, MAX_RECENT_SEARCHES)
      : []
  } catch {
    return []
  }
}

/**
 * The next history after recording `query`: trimmed, moved to the front, with
 * an accent- and case-insensitive duplicate dropped, capped at five. A blank or
 * oversized query leaves the history unchanged. Pure.
 */
export function withRecentSearch(
  history: readonly string[],
  query: string,
): string[] {
  const trimmed = query.replace(/\s+/g, " ").trim()
  if (trimmed.length === 0 || trimmed.length > MAX_QUERY_LENGTH) {
    return [...history]
  }
  const key = foldKey(trimmed)
  return [trimmed, ...history.filter((entry) => foldKey(entry) !== key)].slice(
    0,
    MAX_RECENT_SEARCHES,
  )
}

export function getRecentSearches(): string[] {
  return parseRecentSearches(getString(KEY))
}

export function recordRecentSearch(query: string): void {
  const current = getRecentSearches()
  const next = withRecentSearch(current, query)
  if (next.join("\n") === current.join("\n")) return
  setString(KEY, JSON.stringify(next))
}

export function removeRecentSearch(query: string): void {
  setString(
    KEY,
    JSON.stringify(getRecentSearches().filter((entry) => entry !== query)),
  )
}

export function clearRecentSearches(): void {
  remove(KEY)
}

/** Reactive history, newest first. */
export function useRecentSearches(): string[] {
  return useParsedStoredString(KEY, parseRecentSearches)
}
