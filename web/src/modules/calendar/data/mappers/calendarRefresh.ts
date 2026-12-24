import { z } from "zod"
import type { CalendarRefresh, SyncedCalendar } from "../../types"
import { parseSyncedCalendars } from "./calendars"

const refreshSchema = z.object({
  calendars: z.array(z.unknown()),
  statuses: z.array(
    z.object({ token: z.string(), status: z.enum(["found", "not_found"]) }),
  ),
})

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
 * Reads the answer to a refresh of `tokens`. Throws when it has another shape or
 * says nothing of one of them: only a clear answer can change what is saved. A
 * calendar that cannot be read is left out, and so keeps its last classes.
 */
export function parseCalendarRefresh(
  payload: unknown,
  tokens: readonly string[],
): CalendarRefresh {
  const { calendars, statuses } = refreshSchema.parse(payload)
  const statusOf = new Map(statuses.map(({ token, status }) => [token, status]))
  if (!tokens.every((token) => statusOf.has(token)))
    throw new Error("A calendar has no status")
  return {
    calendars: calendars.flatMap(readCalendar),
    missing: tokens.filter((token) => statusOf.get(token) === "not_found"),
  }
}
