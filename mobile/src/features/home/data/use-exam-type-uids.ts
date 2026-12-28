import {
  and,
  calendarEvents,
  classEventId,
  preferredClass,
  db,
  eq,
  gt,
  lt,
  useLiveQuery,
} from "@/db"

// The rendering domain does not carry the server's event `type`, so Home reads
// the synced uids typed `exam` in its window straight from the cache, live, for
// the canonical detector (`isExamCalendarEvent`): the server type first, then
// unambiguous keywords in the title or a tag — as Tasks & exams and reminders do.
export function useExamTypeUids(from: Date, to: Date): ReadonlySet<string> {
  const fromIso = from.toISOString()
  const toIso = to.toISOString()
  const { data } = useLiveQuery(
    db
      .select({ uid: classEventId })
      .from(calendarEvents)
      .where(
        and(
          preferredClass,
          eq(calendarEvents.type, "exam"),
          gt(calendarEvents.endsAt, fromIso),
          lt(calendarEvents.startsAt, toIso),
        ),
      ),
    [fromIso, toIso],
  )
  return new Set(data.map((row) => row.uid))
}
