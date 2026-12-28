import {
  and,
  calendarEvents,
  classEventId,
  preferredClass,
  db,
  eq,
  gt,
  gte,
  lt,
  or,
  useLiveQuery,
} from "@/db"
import { useTasks } from "@/features/event-checklists/data"

import type { ChecklistItemSummary } from "./planner"

// The two reactive reads the planner needs beyond the shared calendar events
// source (which already drops cancelled, hidden and invisible-calendar events).
// Both follow the database, so a checklist toggle or a sync re-plans the reminders.
// B-1: only this data/ sublayer touches @/db.

export interface ChecklistSource {
  /** By the `eventKey` of the date that shows them: the id, for an event without a series. */
  byEventUid: ReadonlyMap<string, readonly ChecklistItemSummary[]>
  ready: boolean
}

/** Every UNCHECKED checklist item, grouped by the date that shows it, in display order. */
export function useUncheckedChecklistItems(): ChecklistSource {
  const { byDate, ready, error } = useTasks()
  // React Compiler memoizes this derivation on `byDate` (no manual useMemo).
  const byEventUid = new Map<string, readonly ChecklistItemSummary[]>()
  for (const [key, tasks] of byDate) {
    const open = tasks.flatMap(({ item: { content, isChecked } }) =>
      isChecked ? [] : [{ content, isChecked }],
    )
    if (open.length > 0) byEventUid.set(key, open)
  }
  return { byEventUid, ready: ready && error === undefined }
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
    .select({ uid: classEventId })
    .from(calendarEvents)
    .where(
      and(
        preferredClass,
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
