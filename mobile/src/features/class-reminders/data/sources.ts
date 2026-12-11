import {
  and,
  asc,
  calendarEvents,
  checklistItems,
  db,
  eq,
  gt,
  gte,
  lt,
  or,
  useLiveQuery,
} from "@/db"

import type { ChecklistItemSummary } from "./planner"

// The two reactive reads the planner needs beyond the shared calendar events
// source (which already drops cancelled, hidden and invisible-calendar events).
// Both are live queries over the @/db seam, so a checklist toggle or a sync
// re-plans the reminders. B-1: only this data/ sublayer touches @/db.

export interface ChecklistSource {
  byEventUid: ReadonlyMap<string, readonly ChecklistItemSummary[]>
  ready: boolean
}

/**
 * Every UNCHECKED checklist item, in display order. Ordered by `order` first:
 * a legacy padded owner uid ("ev-1  ") sorts apart from its trimmed siblings
 * ("ev-1") under BINARY collation, so ordering by uid first would scramble an
 * event whose items mix the two.
 */
export function selectUncheckedChecklistItems() {
  return db
    .select({
      eventUid: checklistItems.eventUid,
      content: checklistItems.content,
      isChecked: checklistItems.isChecked,
    })
    .from(checklistItems)
    .where(eq(checklistItems.isChecked, false))
    .orderBy(asc(checklistItems.order), asc(checklistItems.eventUid))
}

/** Groups rows (already in display order) by their trimmed event uid. */
export function groupChecklistItemsByEvent(
  rows: readonly { eventUid: string; content: string; isChecked: boolean }[],
): Map<string, ChecklistItemSummary[]> {
  const byEventUid = new Map<string, ChecklistItemSummary[]>()
  for (const row of rows) {
    // A legacy whitespace-padded owner uid still keys the (trimmed) event.
    const eventUid = row.eventUid.trim()
    const items = byEventUid.get(eventUid)
    const item = { content: row.content, isChecked: row.isChecked }
    if (items) items.push(item)
    else byEventUid.set(eventUid, [item])
  }
  return byEventUid
}

/** Every UNCHECKED checklist item, grouped by event uid in display order. */
export function useUncheckedChecklistItems(): ChecklistSource {
  const { data, updatedAt } = useLiveQuery(selectUncheckedChecklistItems())
  // React Compiler memoizes this derivation on `data` (no manual useMemo).
  const byEventUid = groupChecklistItemsByEvent(data)
  return { byEventUid, ready: updatedAt !== undefined }
}

export interface ExamSource {
  uids: ReadonlySet<string>
  ready: boolean
}

export interface ExamWindow {
  /** Instant bounds of the window (timed rows), half-open. */
  fromIso: string
  toIso: string
  /** Display-zone civil days of the window (date-only rows), half-open. */
  fromDay: string
  toDay: string
}

/**
 * Synced events the server typed `exam` that OVERLAP the window, with the
 * calendar read's semantics: a timed row by instant overlap, a date-only row
 * (stored as UTC midnights) by civil-day overlap. An exam already under way
 * (a multi-day all-day exam, or today's all-day exam in a UTC- zone whose
 * midnight is later than 00:00Z) is kept.
 */
export function selectExamEventUids({
  fromIso,
  toIso,
  fromDay,
  toDay,
}: ExamWindow) {
  const fromDayIso = `${fromDay}T00:00:00.000Z`
  const toDayIso = `${toDay}T00:00:00.000Z`
  return db
    .select({ uid: calendarEvents.uid })
    .from(calendarEvents)
    .where(
      and(
        eq(calendarEvents.type, "exam"),
        or(
          and(
            eq(calendarEvents.allDay, false),
            lt(calendarEvents.startsAt, toIso),
            // The `gte` arm keeps a zero-duration exam starting at `from`.
            or(
              gt(calendarEvents.endsAt, fromIso),
              gte(calendarEvents.startsAt, fromIso),
            ),
          ),
          and(
            eq(calendarEvents.allDay, true),
            lt(calendarEvents.startsAt, toDayIso),
            gt(calendarEvents.endsAt, fromDayIso),
          ),
        ),
      ),
    )
}

export function useExamEventUids(window: ExamWindow): ExamSource {
  const { fromIso, toIso, fromDay, toDay } = window
  const { data, updatedAt } = useLiveQuery(selectExamEventUids(window), [
    fromIso,
    toIso,
    fromDay,
    toDay,
  ])
  const uids = new Set(data.map((row) => row.uid))
  return { uids, ready: updatedAt !== undefined }
}
