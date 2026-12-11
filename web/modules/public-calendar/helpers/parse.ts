// Defensive parsing of the untrusted `POST /calendars/sync` JSON into the
// viewer's domain model. Cancelled classes are dropped (as in the app), and
// malformed events are dropped rather than crashing the page; a payload without the requested calendar yields null (not found).

import { normalizeHexColor } from "./colors.ts"
import { addDays } from "./dates.ts"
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

/**
 * All-day events are floating civil days: the server stores their DATE at UTC
 * midnight (`2026-12-25T00:00:00.000Z` → `2026-12-26T00:00:00.000Z`). Reading
 * that instant in local time would shift the day (to Dec 24 west of UTC) or
 * spill into a second day (east of UTC), so the UTC calendar date is re-read
 * as a local midnight — the same rule as the app's all-day presentation.
 */
export function floatingCivilDay(instant: Date): Date {
  return new Date(
    instant.getUTCFullYear(),
    instant.getUTCMonth(),
    instant.getUTCDate(),
  )
}

/** `fields.canceled === true` marks a class the school cancelled. */
export function isCancelledEvent(value: unknown): boolean {
  return (
    isObject(value) && isObject(value.fields) && value.fields.canceled === true
  )
}

export function parseEvent(value: unknown): TimetableEvent | null {
  if (!isObject(value)) return null
  const uid = asTrimmedString(value.uid)
  const rawStart = asDate(value.startsAt)
  const rawEnd = asDate(value.endsAt)
  if (!uid || !rawStart || !rawEnd) return null
  const allDay = value.allDay === true
  let start = rawStart
  let end = rawEnd < rawStart ? rawStart : rawEnd
  if (allDay) {
    start = floatingCivilDay(rawStart)
    const endDay = floatingCivilDay(rawEnd)
    // A degenerate end (≤ start) still covers the start day.
    end = endDay > start ? endDay : addDays(start, 1)
  }
  const teachers = Array.isArray(value.teachers)
    ? value.teachers
        .map(asTrimmedString)
        .filter((teacher): teacher is string => teacher !== null)
    : []
  return {
    uid,
    title: asTrimmedString(value.title) ?? "Sans titre",
    start,
    end,
    allDay,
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
        .filter((event) => !isCancelledEvent(event))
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
