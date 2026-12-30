import type {
  CalendarEventCustomFields,
  CalendarEventForPublic,
} from "@/api/generated/timeCalendar.schemas"
import type { CalendarClassRow } from "@/db"
import { decodeSyncedEventRows } from "@/features/calendar/data/event-decoder"
import type { CalendarEvent } from "@/features/calendar/data/types"

// The DTO→row writer + the row→domain reader for synced calendar events (ADR 021,
// building on ADR 011/018). They isolate the TEXT-ISO + JSON-as-TEXT storage
// format. Pure (no `db`) so they unit-test exhaustively without any SQLite mock.
//
// Two directions, two purposes:
//   - dtoToRow         (WRITE)  — the server DTO → a calendar_events ROW, VERBATIM.
//                                 This is the live-sync write path AND the shape the
//                                 Phase-09 importer writes directly: NO data loss
//                                 (full groupColor / type enum / rich tags / full
//                                 fields survive). It carries the importer-fidelity
//                                 guarantee: canonical UTC ISO-8601 dates
//                                 (toISOString()) — the property the TEXT date
//                                 columns rely on — and a canonical JSON string for
//                                 the non-scalar columns.
//   - rowToCalendarEvent (READ) — a stored ROW → the ergonomic domain `CalendarEvent`
//                                 (the EXISTING shape from data/types — no consumer
//                                 change). The domain is a deliberately-lossy
//                                 RENDERING projection (tags→names, canceled only);
//                                 the verbatim fidelity lives in the ROW, never the
//                                 domain (ADR 021 / D1).
//
// dtoToRow is the ONLY place the generated CalendarEventForPublic DTO type touches
// the data layer, and it lives in data/ (B-1, the data/-only-seam rule).

type CalendarEventRow = CalendarClassRow

export function decodeFields(
  raw: string | null,
): CalendarEventCustomFields | null {
  if (raw === null) return null
  try {
    const parsed: unknown = JSON.parse(raw)
    return parsed !== null && typeof parsed === "object"
      ? (parsed as CalendarEventCustomFields)
      : null
  } catch {
    return null
  }
}

// Parse a stored row into the domain `CalendarEvent` for RENDERING — a
// deliberately-lossy projection of the verbatim row: TEXT ISO strings → Date, null
// location/description → undefined, `allDay` already boolean (Drizzle
// `mode: "boolean"`). The rich `EventTag[]` is decoded defensively then projected
// to `tags: string[]` (tag names) — the display surface renders names; the full
// tag objects (and `groupColor`/`type`/the rich `fields`) stay in the row, written
// verbatim by dtoToRow. `canceled` derives from the decoded `fields?.canceled`.
export function rowToCalendarEvent(row: CalendarEventRow): CalendarEvent {
  const event = decodeSyncedEventRows([row]).accepted[0]
  if (event === undefined) throw new TypeError("Invalid calendar event row")
  return event
}

// Serialize the server CalendarEventForPublic DTO → a calendar_events ROW,
// VERBATIM (ADR 021 / D1 — the table's entire justification). Every column the DTO
// carries reaches the row with NO data loss: the full `groupColor` (NOT a mirror of
// `color`), the real `type` enum value (NOT a fabricated `class`), the FULL
// `EventTag[]` (`{name,color,icon}` each, JSON-encoded — not name-only), and the
// FULL `CalendarEventCustomFields` object (`{canceled,shortDescription,subject,
// groupColor}`, JSON-encoded — not `{canceled}` only). Dates are normalized to
// canonical UTC ISO-8601 (toISOString() always emits the `…Z` form, so the text
// columns sort chronologically — the property range filtering relies on; a DTO
// date is already canonical UTC, so this is a no-op preserving fidelity),
// `location`/`description` null → null, `exportedAt` carried from the DTO (its
// server-stamped value, not a re-stamp). The parent `userCalendarId` is attached
// (mirroring Flutter
// `CalendarEvent.fromApi(e, userCalendarId: c.calendar.id)`).
//
// This is the SINGLE write shape: the live sync writes through it AND the Phase-09
// importer writes rows of exactly this shape directly — verbatim fidelity holds
// end-to-end, not just on the import path. The rendering domain is derived FROM the
// row by rowToCalendarEvent, so the lossy domain projection never touches a write.
export function dtoToRow(
  dto: CalendarEventForPublic,
  userCalendarId: string,
): CalendarEventRow {
  // Trimmed exactly like `event-decoder.ts` reads it back, so the stored PK and
  // the decoded identity never disagree (a padded uid would 404 on details, and
  // two uids equal after trimming would collide in the decoder).
  const uid = dto.uid.trim()
  if (uid.length === 0) throw new TypeError("Calendar event uid is blank")
  return {
    uid,
    title: dto.title,
    color: dto.color,
    groupColor: dto.groupColor,
    startsAt: new Date(dto.startsAt).toISOString(),
    endsAt: new Date(dto.endsAt).toISOString(),
    exportedAt: new Date(dto.exportedAt).toISOString(),
    location: dto.location,
    description: dto.description,
    allDay: dto.allDay,
    teachers: JSON.stringify(dto.teachers),
    tags: JSON.stringify(dto.tags),
    fields: dto.fields === null ? null : JSON.stringify(dto.fields),
    type: dto.type,
    userCalendarId,
  }
}

const MS_PER_UTC_DAY = 86_400_000

// `unknown`: the DTO is runtime data, so a `null`/boolean/number date must be
// rejected too — `new Date(null)` is the epoch and would sync as 1970-01-01.
function parseValidDate(value: unknown): Date | null {
  if (typeof value !== "string" || value.trim().length === 0) return null
  const date = new Date(value)
  return Number.isFinite(date.getTime()) ? date : null
}

function isString(value: unknown): value is string {
  return typeof value === "string"
}

function nullableString(value: unknown): string | null {
  return typeof value === "string" ? value : null
}

/**
 * dtoToRow for the live sync, tolerant PER ROW: a DTO that is not an object,
 * whose dates do not parse, or that lacks any value a `calendar_events NOT NULL`
 * column needs (title, color, groupColor, type, allDay, teachers, tags, the
 * parent userCalendarId) is skipped (null) instead of throwing a TypeError /
 * RangeError or failing a SQLite NOT NULL constraint inside `commitSync` — one
 * malformed event from one calendar must never discard the whole sync. The
 * nullable columns (location, description, fields) degrade to null when their
 * runtime type is wrong. A row that no screen could show (`event-decoder.ts`, for
 * example an end before the start or an all-day event not aligned to UTC midnight)
 * is skipped too, without re-parsing the JSON columns it just serialized. The
 * caller counts the skips and reports them once. This function never throws.
 */
export function tryDtoToRow(
  dto: CalendarEventForPublic,
  userCalendarId: string,
): CalendarEventRow | null {
  const raw: unknown = dto
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) return null
  const value = raw as Record<string, unknown>
  if (!isString(value.uid) || !isString(userCalendarId)) return null
  const uid = value.uid.trim()
  if (uid.length === 0 || userCalendarId.trim().length === 0) return null
  if (
    !isString(value.title) ||
    !isString(value.color) ||
    !isString(value.groupColor) ||
    !isString(value.type) ||
    typeof value.allDay !== "boolean" ||
    !Array.isArray(value.teachers) ||
    !value.teachers.every(isString) ||
    !Array.isArray(value.tags)
  ) {
    return null
  }
  const startDate = parseValidDate(value.startsAt)
  const endDate = parseValidDate(value.endsAt)
  const exportedDate = parseValidDate(value.exportedAt)
  if (startDate === null || endDate === null || exportedDate === null) {
    return null
  }
  const startMs = startDate.getTime()
  const endMs = endDate.getTime()
  if (endMs < startMs) return null
  if (
    value.allDay &&
    (endMs === startMs ||
      startMs % MS_PER_UTC_DAY !== 0 ||
      endMs % MS_PER_UTC_DAY !== 0)
  ) {
    return null
  }
  const fields =
    value.fields !== null &&
    typeof value.fields === "object" &&
    !Array.isArray(value.fields)
      ? (value.fields as CalendarEventCustomFields)
      : null
  try {
    return {
      uid,
      title: value.title,
      color: value.color,
      groupColor: value.groupColor,
      startsAt: startDate.toISOString(),
      endsAt: endDate.toISOString(),
      exportedAt: exportedDate.toISOString(),
      location: nullableString(value.location),
      description: nullableString(value.description),
      allDay: value.allDay,
      teachers: JSON.stringify(value.teachers),
      tags: JSON.stringify(value.tags),
      fields: fields === null ? null : JSON.stringify(fields),
      type: value.type,
      userCalendarId,
    }
  } catch {
    // Defensive: e.g. an unserializable tag object (cyclic / BigInt) in JSON.stringify.
    return null
  }
}
