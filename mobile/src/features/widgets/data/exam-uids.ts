import { and, calendarEvents, db, eq, inArray, sql, useLiveQuery } from "@/db"

// The calendar domain event does not carry the server `type`; the widget's exam
// badge reads it straight from the synced cache for the few uids it shows.
const EXAM_TYPE = "exam"

function selectExamUids(uids: readonly string[]) {
  return db
    .select({ uid: calendarEvents.uid })
    .from(calendarEvents)
    .where(
      uids.length === 0
        ? sql`0`
        : and(
            eq(calendarEvents.type, EXAM_TYPE),
            inArray(calendarEvents.uid, [...uids]),
          ),
    )
}

/** The subset of `uids` whose synced row is typed `exam`, live. */
export function useExamEventUids(uids: readonly string[]): ReadonlySet<string> {
  const normalized = [...new Set(uids)].sort()
  const { data } = useLiveQuery(selectExamUids(normalized), [
    normalized.join("\u0000"),
  ])
  return new Set((data ?? []).map((row: { uid: string }) => row.uid))
}
