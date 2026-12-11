import type { calendarEvents, checklistItems, personalEvents } from "@/db"
import {
  type CalendarEvent,
  decodePersonalEventRows,
  decodeSyncedEventRows,
} from "@/features/calendar/data"

import { isExamEvent } from "./exam"
import { type FoldedText, foldText } from "./fold"

export type SyncedEventRow = typeof calendarEvents.$inferSelect
export type PersonalEventRow = typeof personalEvents.$inferSelect
export type ChecklistRow = Pick<
  typeof checklistItems.$inferSelect,
  "eventUid" | "content" | "isChecked" | "order"
>

export interface SearchChecklistItem {
  content: string
  checked: boolean
  folded: FoldedText
}

/** The searchable fields of a document, each folded once at build time. */
export type SearchField =
  | "title"
  | "location"
  | "teachers"
  | "tags"
  | "description"

/**
 * One searchable event, decoded and pre-folded once per data change so a
 * keystroke only scans folded strings (no decoding, no JSON, no SQL).
 */
export interface SearchDocument {
  uid: string
  source: CalendarEvent["identity"]["source"]
  title: string | undefined
  /** Validated `#RRGGBB` event color (user data, not a theme token). */
  color: string
  allDay: boolean
  startsAt: Date
  endsAt: Date
  /** The display text of each searchable field, `undefined` when empty. */
  fields: Readonly<Record<SearchField, string | undefined>>
  folded: Readonly<Partial<Record<SearchField, FoldedText>>>
  isExam: boolean
  checklist: readonly SearchChecklistItem[]
  /** Unchecked checklist items: the "With tasks" filter. */
  openTaskCount: number
}

export interface HiddenEventsInput {
  uidHiddenEvents: readonly string[]
  namedHiddenEvents: readonly string[]
}

export interface SearchSources {
  syncedRows: readonly SyncedEventRow[]
  personalRows: readonly PersonalEventRow[]
  checklistRows: readonly ChecklistRow[]
  hidden: HiddenEventsInput
  /** `user_calendars.id` of every calendar the user keeps visible. */
  visibleCalendarIds: ReadonlySet<string>
}

function joined(values: readonly string[]): string | undefined {
  return values.length > 0 ? values.join(", ") : undefined
}

function collapseWhitespace(value: string | undefined): string | undefined {
  const collapsed = value?.replace(/\s+/g, " ").trim()
  return collapsed === undefined || collapsed.length === 0
    ? undefined
    : collapsed
}

function groupChecklist(
  rows: readonly ChecklistRow[],
): Map<string, SearchChecklistItem[]> {
  const byEvent = new Map<string, ChecklistRow[]>()
  for (const row of rows) {
    const list = byEvent.get(row.eventUid)
    if (list === undefined) byEvent.set(row.eventUid, [row])
    else list.push(row)
  }
  const items = new Map<string, SearchChecklistItem[]>()
  for (const [eventUid, list] of byEvent) {
    items.set(
      eventUid,
      list
        .sort((left, right) => left.order - right.order)
        .map((row) => ({
          content: row.content,
          checked: row.isChecked,
          folded: foldText(row.content),
        })),
    )
  }
  return items
}

/**
 * Whether the user can see this event in the calendar: not cancelled, not
 * hidden (by uid or by title — synced events only, as in the calendar), and on
 * a visible calendar. Mirrors the calendar's events-source filter.
 */
export function isSearchable(
  event: CalendarEvent,
  hiddenUids: ReadonlySet<string>,
  hiddenNames: ReadonlySet<string>,
  visibleCalendarIds: ReadonlySet<string>,
): boolean {
  if (event.canceled) return false
  if (event.identity.source === "personal") return true
  if (hiddenUids.has(event.identity.uid)) return false
  if (event.title !== undefined && hiddenNames.has(event.title)) return false
  return (
    event.userCalendarId !== undefined &&
    visibleCalendarIds.has(event.userCalendarId)
  )
}

function foldFields(
  fields: Record<SearchField, string | undefined>,
): Partial<Record<SearchField, FoldedText>> {
  const folded: Partial<Record<SearchField, FoldedText>> = {}
  for (const field of Object.keys(fields) as SearchField[]) {
    const value = fields[field]
    if (value !== undefined) folded[field] = foldText(value)
  }
  return folded
}

/** Decode, filter and pre-fold every searchable event. Pure. */
export function buildSearchDocuments(sources: SearchSources): SearchDocument[] {
  const types = new Map<string, string>()
  for (const row of sources.syncedRows) types.set(row.uid, row.type)
  const checklist = groupChecklist(sources.checklistRows)
  const hiddenUids = new Set(sources.hidden.uidHiddenEvents)
  const hiddenNames = new Set(sources.hidden.namedHiddenEvents)
  const events = [
    ...decodeSyncedEventRows(sources.syncedRows).accepted,
    ...decodePersonalEventRows(sources.personalRows).accepted,
  ]

  return events.flatMap((event): SearchDocument[] => {
    if (
      !isSearchable(event, hiddenUids, hiddenNames, sources.visibleCalendarIds)
    ) {
      return []
    }
    const uid = event.identity.uid
    const items = checklist.get(uid) ?? []
    const fields = {
      title: event.title,
      location: event.location,
      teachers: joined(event.teachers),
      tags: joined(event.tags),
      description: collapseWhitespace(event.description),
    }
    return [
      {
        uid,
        source: event.identity.source,
        title: event.title,
        color: event.color,
        allDay: event.allDay,
        startsAt: event.startsAt,
        endsAt: event.endsAt,
        fields,
        folded: foldFields(fields),
        isExam: isExamEvent({
          type: types.get(uid),
          title: event.title,
          tags: event.tags,
        }),
        checklist: items,
        openTaskCount: items.reduce(
          (count, item) => (item.checked ? count : count + 1),
          0,
        ),
      },
    ]
  })
}
