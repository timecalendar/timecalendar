import { z } from "zod"
import type { CalendarRefresh, SyncedCalendar } from "../../types"
import { parseSyncedCalendars } from "./calendars"

const refreshSchema = z.object({
  calendars: z.array(z.unknown()),
  statuses: z.array(
    z.object({ token: z.string(), status: z.enum(["found", "not_found"]) }),
  ),
})

const withToken = z.object({ calendar: z.object({ token: z.string() }) })
const withEvents = z.object({ events: z.array(z.unknown()) })

/**
 * A calendar of the answer, or none when it cannot be read. Classes that are
 * there and all unreadable are not an empty timetable.
 */
const readCalendar = (raw: unknown): SyncedCalendar[] => {
  const received = withEvents.safeParse(raw)
  if (!received.success) return []
  return parseSyncedCalendars([raw]).filter(
    ({ events }) => events.length > 0 || received.data.events.length === 0,
  )
}

/**
 * Reads the answer to a refresh of `tokens`. Throws when it has another shape,
 * says nothing of one of them or contradicts itself: only a clear answer can
 * change what is saved. A calendar that the server has and that cannot be read
 * is `unread`: it keeps its last classes, and the others refresh.
 */
export function parseCalendarRefresh(
  payload: unknown,
  tokens: readonly string[],
): CalendarRefresh {
  const { calendars, statuses } = refreshSchema.parse(payload)
  const statusOf = new Map<string, "found" | "not_found">()
  for (const { token, status } of statuses) {
    if ((statusOf.get(token) ?? status) !== status)
      throw new Error("A calendar has two statuses")
    statusOf.set(token, status)
  }
  if (!tokens.every((token) => statusOf.has(token)))
    throw new Error("A calendar has no status")

  const received = calendars.flatMap((raw) => {
    const { data } = withToken.safeParse(raw)
    return data ? [data.calendar.token] : []
  })
  if (new Set(received).size < received.length)
    throw new Error("A calendar is there twice")
  for (const token of received)
    if (!tokens.includes(token) || statusOf.get(token) !== "found")
      throw new Error("A calendar should not be there")

  const read = calendars.flatMap(readCalendar)
  const readTokens = new Set(read.map(({ calendar }) => calendar.token))
  const found = tokens.filter((token) => statusOf.get(token) === "found")
  return {
    calendars: read,
    missing: tokens.filter((token) => statusOf.get(token) === "not_found"),
    unread: found.filter((token) => !readTokens.has(token)),
  }
}
