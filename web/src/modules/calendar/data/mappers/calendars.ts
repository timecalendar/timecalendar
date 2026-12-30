import { isExamType } from "@timecalendar/client-core/exams"
import { MAX_TITLE_LENGTH } from "../../business/longTitles"
import {
  EVENT_TYPES,
  type CalendarEventData,
  type CalendarEventTag,
  type CalendarEventType,
  type SyncedCalendar,
  type SyncedCalendarInfo,
} from "../../types"

// The sync endpoint relays timetables scraped from school systems: every field
// is treated as untrusted. Malformed events are dropped (never the whole
// calendar), strings are bounded and, unless they identify a class, trimmed, and colours must be opaque
// `#RRGGBB` hex before they can reach a style.

export const DEFAULT_EVENT_COLOR = "#64748B"

const MAX_EVENTS_PER_CALENDAR = 5000
const MAX_TEXT = 4000
const MAX_SHORT = 300
const MAX_LIST = 30

type UnknownRecord = Record<string, unknown>

const isRecord = (value: unknown): value is UnknownRecord =>
  typeof value === "object" && value !== null && !Array.isArray(value)

const HEX6 = /^#[0-9a-f]{6}$/i
const HEX3 = /^#[0-9a-f]{3}$/i

/** An opaque `#RRGGBB` (uppercase) for a 3- or 6-digit hex, else `fallback`. */
export function sanitizeHexColor(
  value: unknown,
  fallback = DEFAULT_EVENT_COLOR,
): string {
  if (typeof value !== "string") return fallback
  const trimmed = value.trim()
  if (HEX6.test(trimmed)) return trimmed.toUpperCase()
  if (HEX3.test(trimmed)) {
    const [r, g, b] = trimmed.slice(1)
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase()
  }
  return fallback
}

const text = (value: unknown, max: number): string | null => {
  if (typeof value !== "string") return null
  const trimmed = value.trim()
  if (!trimmed) return null
  return trimmed.length > max ? `${trimmed.slice(0, max - 1)}…` : trimmed
}

/** What identifies a class is not even trimmed; null when blank. */
const asReceived = (value: unknown): string | null =>
  typeof value === "string" && value.trim() ? value : null

const parseInstantMs = (value: unknown): number | null => {
  if (typeof value !== "string" || value.length > 64) return null
  const time = Date.parse(value)
  return Number.isFinite(time) ? time : null
}

/** A valid ISO instant, normalised, or null. */
export const parseInstant = (value: unknown): string | null => {
  const time = parseInstantMs(value)
  return time === null ? null : new Date(time).toISOString()
}

const stringList = (value: unknown): string[] =>
  Array.isArray(value)
    ? value
        .map((item) => text(item, MAX_SHORT))
        .filter((item): item is string => item !== null)
        .slice(0, MAX_LIST)
    : []

const parseTags = (value: unknown): CalendarEventTag[] =>
  Array.isArray(value)
    ? value
        .filter(isRecord)
        .map((tag) => {
          const name = text(tag.name, 60)
          return name ? { name, color: sanitizeHexColor(tag.color) } : null
        })
        .filter((tag): tag is CalendarEventTag => tag !== null)
        .slice(0, MAX_LIST)
    : []

const parseType = (value: unknown): CalendarEventType => {
  if (typeof value === "string" && isExamType(value)) return "exam"
  return EVENT_TYPES.find((type) => type === value) ?? "class"
}

/** One untrusted event, or null when it lacks a uid, a title or a valid range. */
export function parseCalendarEvent(raw: unknown): CalendarEventData | null {
  if (!isRecord(raw)) return null
  const uid = asReceived(raw.uid)
  const title = asReceived(raw.title)
  const startMs = parseInstantMs(raw.startsAt)
  const endMs = parseInstantMs(raw.endsAt)
  if (!uid || !title || startMs === null || endMs === null) return null
  if (endMs < startMs) return null
  const start = new Date(startMs).toISOString()
  // A zero-length event still gets a visible block.
  const end = new Date(
    endMs === startMs ? startMs + 30 * 60_000 : endMs,
  ).toISOString()
  const fields = isRecord(raw.fields) ? raw.fields : {}
  return {
    uid,
    title:
      title.length > MAX_TITLE_LENGTH ? text(title, MAX_TITLE_LENGTH)! : title,
    start,
    end,
    allDay: raw.allDay === true,
    type: parseType(raw.type),
    color: sanitizeHexColor(raw.color),
    location: text(raw.location, MAX_SHORT),
    description: text(raw.description, MAX_TEXT),
    teachers: stringList(raw.teachers),
    tags: parseTags(raw.tags),
    canceled: fields.canceled === true,
  }
}

/**
 * Longest calendar name this browser keeps. Above the limit for a new name
 * (`CALENDAR_NAME_MAX_LENGTH`), so names saved before it applied stay whole.
 */
export const STORED_CALENDAR_NAME_MAX_LENGTH = 120

function parseCalendarInfo(raw: unknown): SyncedCalendarInfo | null {
  if (!isRecord(raw)) return null
  const id = text(raw.id, 100)
  const token = text(raw.token, 200)
  if (!id || !token) return null
  return {
    id,
    token,
    name: text(raw.name, STORED_CALENDAR_NAME_MAX_LENGTH) ?? "",
    schoolId: text(raw.schoolId, 100),
    schoolName: text(raw.schoolName, 200),
    lastUpdatedAt: parseInstant(raw.lastUpdatedAt),
  }
}

/** Parses the sync endpoint's payload; anything that is not a calendar is skipped. */
export function parseSyncedCalendars(payload: unknown): SyncedCalendar[] {
  if (!Array.isArray(payload)) return []
  const result: SyncedCalendar[] = []
  for (const item of payload) {
    if (!isRecord(item)) continue
    const calendar = parseCalendarInfo(item.calendar)
    if (!calendar) continue
    const rawEvents = Array.isArray(item.events)
      ? item.events.slice(0, MAX_EVENTS_PER_CALENDAR)
      : []
    const events = rawEvents
      .map(parseCalendarEvent)
      .filter((event): event is CalendarEventData => event !== null)
    result.push({ calendar, events })
  }
  return result
}
