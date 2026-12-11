import {
  and,
  asc,
  calendarEvents,
  checklistItems,
  db,
  eq,
  gte,
  lt,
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

/** Every UNCHECKED checklist item, grouped by event uid in display order. */
export function useUncheckedChecklistItems(): ChecklistSource {
  const { data, updatedAt } = useLiveQuery(
    db
      .select({
        eventUid: checklistItems.eventUid,
        content: checklistItems.content,
        isChecked: checklistItems.isChecked,
      })
      .from(checklistItems)
      .where(eq(checklistItems.isChecked, false))
      .orderBy(asc(checklistItems.eventUid), asc(checklistItems.order)),
  )
  // React Compiler memoizes this derivation on `data` (no manual useMemo).
  const byEventUid = new Map<string, ChecklistItemSummary[]>()
  for (const row of data) {
    const items = byEventUid.get(row.eventUid)
    const item = { content: row.content, isChecked: row.isChecked }
    if (items) items.push(item)
    else byEventUid.set(row.eventUid, [item])
  }
  return { byEventUid, ready: updatedAt !== undefined }
}

export interface ExamSource {
  uids: ReadonlySet<string>
  ready: boolean
}

/** Synced events the server typed `exam`, starting inside [fromIso, toIso). */
export function useExamEventUids(fromIso: string, toIso: string): ExamSource {
  const { data, updatedAt } = useLiveQuery(
    db
      .select({ uid: calendarEvents.uid })
      .from(calendarEvents)
      .where(
        and(
          eq(calendarEvents.type, "exam"),
          gte(calendarEvents.startsAt, fromIso),
          lt(calendarEvents.startsAt, toIso),
        ),
      ),
    [fromIso, toIso],
  )
  const uids = new Set(data.map((row) => row.uid))
  return { uids, ready: updatedAt !== undefined }
}
