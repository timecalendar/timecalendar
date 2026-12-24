import type {
  CalendarWithContent,
  SyncCalendarsV1Response,
} from "@/api/generated/timeCalendar.schemas"

export interface RefreshAnswer {
  /** The calendars whose classes came. One of `found` can be absent. */
  calendars: CalendarWithContent[]
  /** The tokens of the calendars that the server has. */
  found: Set<string>
  /** The tokens of those it no longer has. */
  missing: Set<string>
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null

/** The token of a calendar that can be read, else null. */
function tokenOf(entry: unknown): string | null {
  if (!isObject(entry) || !isObject(entry.calendar)) return null
  const { id, token, name } = entry.calendar
  const isReadable =
    typeof id === "string" &&
    typeof token === "string" &&
    typeof name === "string" &&
    Array.isArray(entry.events)
  return isReadable ? (token as string) : null
}

/**
 * Reads the answer to a refresh of `tokens`. Throws when it has another shape (a
 * captive portal, a proxy), says nothing of one of them or contradicts itself: only a
 * clear answer can change what the phone holds. A calendar that the server has and
 * that cannot be read is left out, so its classes stay.
 */
export function readRefreshAnswer(
  payload: SyncCalendarsV1Response,
  tokens: readonly string[],
): RefreshAnswer {
  const { calendars, statuses }: Record<string, unknown> = isObject(payload)
    ? payload
    : {}
  if (!Array.isArray(calendars) || !Array.isArray(statuses))
    throw new TypeError("Not the answer to a refresh")

  const found = new Set<string>()
  const missing = new Set<string>()
  for (const status of statuses as SyncCalendarsV1Response["statuses"]) {
    if (status?.status === "found") found.add(status.token)
    else if (status?.status === "not_found") missing.add(status.token)
    else throw new TypeError("Unknown status of a calendar")
  }
  for (const token of tokens)
    if (found.has(token) === missing.has(token))
      throw new TypeError("A calendar needs one status")

  const received = new Set<string>()
  const readable = (calendars as CalendarWithContent[]).filter((entry) => {
    const token = tokenOf(entry)
    if (token === null) return false
    if (received.has(token) || !found.has(token) || !tokens.includes(token))
      throw new TypeError("A calendar should not be there")
    received.add(token)
    return true
  })
  return { calendars: readable, found, missing }
}
