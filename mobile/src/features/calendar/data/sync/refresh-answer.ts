import type {
  CalendarWithContent,
  SyncCalendarsV1Response,
} from "@/api/generated/timeCalendar.schemas"
import {
  readRefreshProblem,
  type RefreshProblem,
} from "@/features/calendar-sources/data/user-calendars"

export interface RefreshAnswer {
  /** The calendars whose classes came. One of `found` can be absent. */
  calendars: CalendarWithContent[]
  /** The tokens of the calendars that the server has. */
  found: Set<string>
  /** The tokens of those it no longer has. */
  missing: Set<string>
  /** Why some of `found` no longer get new classes, by calendar id. */
  problems: Map<string, RefreshProblem>
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null

/** The id and the token of a calendar that can be read, else null. */
function identityOf(entry: unknown): { id: string; token: string } | null {
  if (!isObject(entry) || !isObject(entry.calendar)) return null
  const { id, token, name } = entry.calendar
  return typeof id === "string" &&
    typeof token === "string" &&
    typeof name === "string" &&
    Array.isArray(entry.events)
    ? { id, token }
    : null
}

/**
 * Reads the answer to a refresh of the calendars `asked`, their ids by token. Throws
 * when it has another shape (a captive portal, a proxy), says nothing of one of them,
 * gives one another id or contradicts itself: only a clear answer can change what the
 * phone holds. A calendar that the server has and that cannot be read is left out, so
 * its classes stay.
 */
export function readRefreshAnswer(
  payload: SyncCalendarsV1Response,
  asked: ReadonlyMap<string, string>,
): RefreshAnswer {
  const { calendars, statuses }: Record<string, unknown> = isObject(payload)
    ? payload
    : {}
  if (!Array.isArray(calendars) || !Array.isArray(statuses))
    throw new TypeError("Not the answer to a refresh")

  const found = new Set<string>()
  const missing = new Set<string>()
  const problems = new Map<string, RefreshProblem>()
  for (const status of statuses as SyncCalendarsV1Response["statuses"]) {
    if (!asked.has(status?.token)) continue
    if (status.status === "found") {
      found.add(status.token)
      const problem = readRefreshProblem(status.problem)
      if (problem) problems.set(asked.get(status.token)!, problem)
    } else if (status.status === "not_found") missing.add(status.token)
    else throw new TypeError("Unknown status of a calendar")
  }
  for (const token of asked.keys())
    if (found.has(token) === missing.has(token))
      throw new TypeError("A calendar needs one status")

  const received = new Set<string>()
  const readable = (calendars as CalendarWithContent[]).filter((entry) => {
    const identity = identityOf(entry)
    if (identity === null) return false
    const { id, token } = identity
    if (received.has(token) || !found.has(token) || asked.get(token) !== id)
      throw new TypeError("A calendar should not be there")
    received.add(token)
    return true
  })
  return { calendars: readable, found, missing, problems }
}
