import { useMemo } from "react"

import { checklistItems, db, inArray, sql, useLiveQuery } from "@/db"

import { trimmedChecklistEventUid } from "./owner-uid"

export interface ChecklistProgress {
  completed: number
  total: number
  isComplete: boolean
}

export type ChecklistProgressMap = ReadonlyMap<string, ChecklistProgress>

interface ChecklistProgressRow {
  eventUid: string
  isChecked: boolean
}

export function aggregateChecklistProgress(
  rows: readonly ChecklistProgressRow[],
): ChecklistProgressMap {
  const counts = new Map<string, { completed: number; total: number }>()

  for (const row of rows) {
    // A legacy padded owner uid counts toward the trimmed event's progress.
    const eventUid = row.eventUid.trim()
    const current = counts.get(eventUid) ?? { completed: 0, total: 0 }
    current.total += 1
    if (row.isChecked) current.completed += 1
    counts.set(eventUid, current)
  }

  return new Map(
    [...counts].map(([eventUid, progress]) => [
      eventUid,
      {
        ...progress,
        isComplete: progress.total > 0 && progress.completed === progress.total,
      },
    ]),
  )
}

function normalizeEventUids(eventUids: readonly string[]): string[] {
  return [
    ...new Set(
      eventUids.map((uid) => uid.trim()).filter((uid) => uid.length > 0),
    ),
  ].sort()
}

function selectProgressRows(normalizedUids: readonly string[]) {
  return db
    .select({
      eventUid: checklistItems.eventUid,
      isChecked: checklistItems.isChecked,
    })
    .from(checklistItems)
    .where(
      normalizedUids.length === 0
        ? sql`0`
        : inArray(trimmedChecklistEventUid(), [...normalizedUids]),
    )
}

// SQLite caps bound variables per statement (999 on older builds). A calendar
// window of several chunks easily holds 1000+ event uids, so the IN list is
// split well under the cap and the per-chunk rows merged — each uid lands in
// exactly one chunk, so the aggregate is identical to a single read.
export const PROGRESS_UID_CHUNK_SIZE = 500

/** One set-oriented checklist read, for a store that owns its own refresh. */
export async function readChecklistProgress(
  eventUids: readonly string[],
): Promise<ChecklistProgressMap> {
  const normalized = normalizeEventUids(eventUids)
  if (normalized.length === 0) return new Map()
  const rows: ChecklistProgressRow[] = []
  for (let i = 0; i < normalized.length; i += PROGRESS_UID_CHUNK_SIZE) {
    rows.push(
      ...(await selectProgressRows(
        normalized.slice(i, i + PROGRESS_UID_CHUNK_SIZE),
      )),
    )
  }
  return aggregateChecklistProgress(rows)
}

/** One reactive, set-oriented checklist read for a whole summary screen. */
export function useChecklistProgress(
  eventUids: readonly string[],
): ChecklistProgressMap {
  const normalizedUids = useMemo(
    () => normalizeEventUids(eventUids),
    [eventUids],
  )
  const dependencyKey = normalizedUids.join("\u0000")
  const { data } = useLiveQuery(selectProgressRows(normalizedUids), [
    dependencyKey,
  ])

  return useMemo(() => aggregateChecklistProgress(data), [data])
}
