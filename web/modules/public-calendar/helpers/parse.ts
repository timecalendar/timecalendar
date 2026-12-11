// Defensive parsing of the untrusted `POST /calendars/sync` JSON into the
// viewer's domain model. Malformed events are dropped rather than crashing the
// page; a payload without the requested calendar yields null (not found).

import { normalizeHexColor } from "./colors.ts"
import {
  EVENT_KINDS,
  type EventKind,
  type EventTag,
  type PublicTimetable,
  type TimetableEvent,
} from "./types.ts"

type JsonObject = Record<string, unknown>

const isObject = (value: unknown): value is JsonObject =>
  typeof value === "object" && value !== null && !Array.isArray(value)

const asString = (value: unknown): string | null =>
  typeof value === "string" ? value : null

const asTrimmedString = (value: unknown): string | null => {
  const text = asString(value)?.trim()
  return text ? text : null
}

const asDate = (value: unknown): Date | null => {
  if (typeof value !== "string" && typeof value !== "number") return null
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

const isEventKind = (value: unknown): value is EventKind =>
  typeof value === "string" &&
  (EVENT_KINDS as readonly string[]).includes(value)

function parseTags(value: unknown): EventTag[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((tag): EventTag[] => {
    if (!isObject(tag)) return []
    const name = asTrimmedString(tag.name)
    return name ? [{ name, color: normalizeHexColor(tag.color) }] : []
  })
}

export function parseEvent(value: unknown): TimetableEvent | null {
  if (!isObject(value)) return null
  const uid = asTrimmedString(value.uid)
  const start = asDate(value.startsAt)
  const end = asDate(value.endsAt)
  if (!uid || !start || !end) return null
  const teachers = Array.isArray(value.teachers)
    ? value.teachers
        .map(asTrimmedString)
        .filter((teacher): teacher is string => teacher !== null)
    : []
  return {
    uid,
    title: asTrimmedString(value.title) ?? "Sans titre",
    start,
    end: end < start ? start : end,
    allDay: value.allDay === true,
    location: asTrimmedString(value.location),
    description: asTrimmedString(value.description),
    teachers,
    kind: isEventKind(value.type) ? value.type : "class",
    color: normalizeHexColor(value.color),
    tags: parseTags(value.tags),
  }
}

export function compareEvents(a: TimetableEvent, b: TimetableEvent): number {
  return (
    a.start.getTime() - b.start.getTime() ||
    a.end.getTime() - b.end.getTime() ||
    a.title.localeCompare(b.title)
  )
}

/**
 * Picks the calendar matching `token` out of a sync response (an array of
 * `{ calendar, events }`). Returns null when it is absent or malformed.
 */
export function parseSyncResponse(
  payload: unknown,
  token: string,
): PublicTimetable | null {
  if (!Array.isArray(payload)) return null
  const entry = payload.find(
    (item): item is JsonObject =>
      isObject(item) &&
      isObject(item.calendar) &&
      item.calendar.token === token,
  )
  if (!entry || !isObject(entry.calendar)) return null
  const calendar = entry.calendar
  const events = Array.isArray(entry.events)
    ? entry.events
        .map(parseEvent)
        .filter((event): event is TimetableEvent => event !== null)
        .sort(compareEvents)
    : []
  return {
    calendar: {
      name: asTrimmedString(calendar.name) ?? "Emploi du temps",
      schoolName: asTrimmedString(calendar.schoolName),
      lastUpdatedAt: asDate(calendar.lastUpdatedAt),
    },
    events,
  }
}

/** nanoid tokens are 21 URL-safe characters; allow some headroom. */
export function isPlausibleToken(token: string): boolean {
  return /^[A-Za-z0-9_-]{8,128}$/.test(token)
}
