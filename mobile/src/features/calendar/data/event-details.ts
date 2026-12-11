import type {
  CalendarEventCustomFields,
  EventTag,
  EventTypeEnum,
} from "@/api/generated/timeCalendar.schemas"
import { EventTypeEnum as EventTypeEnumValues } from "@/api/generated/timeCalendar.schemas"
import {
  calendarEvents,
  db,
  eq,
  isoToDate,
  or,
  personalEvents,
  sql,
  useLiveQuery,
} from "@/db"
import { parseJsonArray } from "@/storage"

import { normalizeExamSubjectKey } from "./exam-overrides"
import { decodeFields } from "./sync/types"

// The RICH event-details read — the FIRST consumer of the verbatim calendar_events
// row (ADR 021 / D1: the verbatim fidelity lives in the ROW, never the lossy
// rendering domain). `rowToEventDetails` is the rich counterpart to the lossy
// `rowToCalendarEvent` (data/sync/types.ts): it keeps the fields the rendering
// projection deliberately drops — `groupColor`, the real `type` enum, `exportedAt`,
// and the FULL `tags: {name,color,icon}[]` (not name-only). The grid/agenda do not
// need those, so widening the rendering CalendarEvent would bloat every tile's data
// for this one consumer (D3 — rejected). This is a SEPARATE rich read.
//
// UNIFIED for BOTH event kinds (ADR 024 / decision 4 — Flutter parity, both
// EventInterface open the same EventDetailsScreen): the read resolves EITHER a
// synced calendar_events row OR a personal personal_events row for the uid and
// returns a discriminated EventDetails (`kind`). The personal branch fills the
// sync-only fields with safe defaults (groupColor = color, the `class` type,
// empty tags/teachers, empty userCalendarId) so the screen renders the shared
// title/date/lines/footer for both. The uid is unique across the two tables, so
// at most one query resolves a row.

type CalendarEventRow = typeof calendarEvents.$inferSelect
type PersonalEventRow = typeof personalEvents.$inferSelect

// The full tag shape (mirrors the generated EventTag) — the lossy domain projects
// tags to names only; the details surface needs color + icon too.
export type EventDetailsTag = EventTag

// The rich domain type the details screen consumes — Date timestamps, the full
// tags, and the rich fields the lossy CalendarEvent drops. `kind` discriminates a
// synced vs. a personal event so the screen keys the origin-specific header action
// (hide/un-hide for synced, Edit for personal).
export interface EventDetails {
  kind: "synced" | "personal"
  id: string
  title: string | undefined
  /** #RRGGBB. */
  color: string
  /** #RRGGBB — the source-calendar group color (lossy domain drops it). */
  groupColor: string
  type: EventTypeEnum
  startsAt: Date
  endsAt: Date
  /** All-day event — the title block formats the date(s) with no time. */
  allDay: boolean
  /** Server-stamped last-update time (the footer; lossy domain drops it). */
  exportedAt: Date
  location: string | undefined
  description: string | undefined
  teachers: string[]
  tags: EventDetailsTag[]
  canceled: boolean
  userCalendarId: string
}

const EVENT_TYPES = new Set<string>(Object.values(EventTypeEnumValues))

// Narrow the verbatim TEXT `type` to the EventTypeEnum union, falling back safely
// for an unknown/legacy value (importer fidelity — ADR 021: an unrecognized value
// must not throw the read; `class` is the generic catch-all the wire format uses).
function narrowType(raw: string): EventTypeEnum {
  return EVENT_TYPES.has(raw)
    ? (raw as EventTypeEnum)
    : EventTypeEnumValues.class
}

function optionalText(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : undefined
}

function teachers(raw: unknown): string[] {
  return parseJsonArray<unknown>(
    typeof raw === "string" ? raw : undefined,
  ).flatMap((value) => {
    const teacher = optionalText(value)
    return teacher === undefined ? [] : [teacher]
  })
}

function tags(raw: unknown): EventDetailsTag[] {
  return parseJsonArray<unknown>(
    typeof raw === "string" ? raw : undefined,
  ).flatMap((value) => {
    if (value === null || typeof value !== "object") return []
    const candidate = value as Record<string, unknown>
    const name = optionalText(candidate.name)
    const color = optionalText(candidate.color)
    const icon = optionalText(candidate.icon)
    return name === undefined ||
      color === undefined ||
      icon === undefined ||
      !/^#[0-9A-F]{6}$/i.test(color)
      ? []
      : [{ name, color: color.toUpperCase(), icon }]
  })
}

// Parse a stored row into the RICH EventDetails — TEXT ISO → Date (incl.
// exportedAt), null location/description → undefined, the JSON columns decoded
// DEFENSIVELY (corrupt/legacy → [] / null, never throw — the ADR-021/D2 total-read
// posture, reusing the same decoders the sync mapper uses). Pure: no db, no React,
// no t().
export function rowToEventDetails(row: CalendarEventRow): EventDetails {
  const fields: CalendarEventCustomFields | null = decodeFields(row.fields)
  return {
    kind: "synced",
    id: row.uid,
    title: optionalText(row.title),
    color: row.color,
    groupColor: row.groupColor,
    type: narrowType(row.type),
    startsAt: isoToDate(row.startsAt),
    endsAt: isoToDate(row.endsAt),
    allDay: row.allDay,
    exportedAt: isoToDate(row.exportedAt),
    location: optionalText(row.location),
    description: optionalText(row.description),
    teachers: teachers(row.teachers),
    tags: tags(row.tags),
    // `=== true` (not `?? false`) so a corrupt/legacy non-boolean `canceled`
    // degrades to false (the D2 defensive posture applied at the field level),
    // mirroring rowToCalendarEvent.
    canceled: fields?.canceled === true,
    userCalendarId: row.userCalendarId,
  }
}

// Map a personal_events row → EventDetails (ADR 024 / decision 4). A personal
// event lacks the sync-only fields, so they take safe defaults: groupColor = the
// event color, the generic `class` type, no tags/teachers, never canceled, an
// EMPTY userCalendarId (the kind tag — not the empty string — is what the screen
// keys the header action on; the empty id keeps any incidental `userCalendarId`
// reader inert). Pure (no db/React/t()).
export function personalRowToEventDetails(row: PersonalEventRow): EventDetails {
  return {
    kind: "personal",
    // Trimmed like the decoder's event id, so a legacy padded row routes (edit,
    // checklist) under the same uid as everywhere else.
    id: row.uid.trim(),
    title: optionalText(row.title),
    color: row.color,
    groupColor: row.color,
    type: EventTypeEnumValues.class,
    startsAt: isoToDate(row.startsAt),
    endsAt: isoToDate(row.endsAt),
    allDay: false,
    exportedAt: isoToDate(row.exportedAt),
    location: optionalText(row.location),
    description: optionalText(row.description),
    teachers: [],
    tags: [],
    canceled: false,
    userCalendarId: "",
  }
}

export interface UseEventDetails {
  event: EventDetails | null
  loading: boolean
  /** Number of synced rows sharing the event's normalized feed title. */
  subjectOccurrenceCount?: number | undefined
}

// Reactive read over the seam's useLiveQuery (mirroring useSyncedEvents): the
// screen re-renders if a sync's replaceAll drops/replaces the row while open, and
// resolves a not-found result (`event === null` after `loading` clears) distinctly
// from the loading state. A missing uid yields { event: null, loading: false }.
//
// UNIFIED — two live queries (synced + personal); the synced row wins when present
// (a uid is unique to one table). loading clears only once BOTH queries have
// resolved, so a personal event isn't briefly shown as not-found while the synced
// query is still pending.
// The characters JS `String.prototype.trim` strips that a legacy uid could
// carry; SQLite's one-argument trim() strips only spaces.
const UID_PADDING = " \t\n\r"

export function useEventDetails(uid: string | undefined): UseEventDetails {
  // Tiles route by the decoder's TRIMMED uid. A legacy personal row stored
  // whitespace-padded (before uids were trimmed on write) is still found by
  // it, as the personal-events repository finds it: the exact match first,
  // else the padded row (personal_events is small, so the non-indexed trim
  // term is cheap).
  const trimmedUid = uid?.trim() ?? ""
  const synced = useLiveQuery(
    db
      .select()
      .from(calendarEvents)
      .where(eq(calendarEvents.uid, uid ?? "")),
    [uid],
  )
  const personal = useLiveQuery(
    db
      .select()
      .from(personalEvents)
      .where(
        or(
          eq(personalEvents.uid, trimmedUid),
          sql`trim(${personalEvents.uid}, ${UID_PADDING}) = ${trimmedUid}`,
        ),
      ),
    [uid],
  )
  // useLiveQuery leaves updatedAt undefined until the first query resolves —
  // that is the loading window. A uid is loading until BOTH tables resolve. A
  // missing uid is resolved (not-found), never loading. A failed read never
  // resolves updatedAt, so an error also ends the loading window: the screen
  // falls back to not-found instead of spinning forever (G3-Mi4).
  const failed = synced.error !== undefined || personal.error !== undefined
  const loading =
    uid !== undefined &&
    !failed &&
    (synced.updatedAt === undefined || personal.updatedAt === undefined)
  const syncedRow = synced.data[0]
  const subjectOccurrenceCount = useSubjectOccurrenceCount(syncedRow?.title)
  if (syncedRow !== undefined) {
    return {
      event: rowToEventDetails(syncedRow),
      loading: false,
      subjectOccurrenceCount,
    }
  }
  const personalRow =
    personal.data.find((row) => row.uid === trimmedUid) ?? personal.data[0]
  return {
    event:
      personalRow === undefined ? null : personalRowToEventDetails(personalRow),
    loading,
    subjectOccurrenceCount: 1,
  }
}

/**
 * Counts how many synced calendar_events rows share `rawTitle`'s normalized
 * subject key, so Event Details knows whether dismissing a false-positive exam
 * affects one occurrence or a recurring series.
 */
export function useSubjectOccurrenceCount(
  rawTitle: string | undefined,
): number {
  const targetKey = normalizeExamSubjectKey(rawTitle)
  const grouped = useLiveQuery(
    db
      .select({
        title: calendarEvents.title,
        occurrences: sql<number>`count(*)`,
      })
      .from(calendarEvents)
      .where(targetKey === "" ? sql`0` : sql`1 = 1`)
      .groupBy(calendarEvents.title),
    [targetKey],
  )
  if (targetKey === "") return 0
  let total = 0
  for (const row of grouped.data) {
    if (normalizeExamSubjectKey(row.title) === targetKey) {
      total += Number(row.occurrences)
    }
  }
  return total
}
