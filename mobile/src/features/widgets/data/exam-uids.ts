import { isExamType } from "@timecalendar/client-core/exams"

import {
  calendarEvents,
  type CalendarClassRow,
  and,
  classColumns,
  classEventId,
  preferredClass,
  db,
  inArray,
  sql,
  useLiveQuery,
} from "@/db"
import {
  decodeSyncedEventRows,
  isExamCalendarEvent,
} from "@/features/calendar/data"

// The calendar domain event does not carry the server `type`, so the widget's
// exam badge reads the few rows it shows straight from the synced cache and
// runs the canonical detector on them (server type first, then the feed title
// and tags), so the badge agrees with Search, the Tasks hub and reminders.

type ExamRow = CalendarClassRow

function selectRows(uids: readonly string[]) {
  return db
    .select(classColumns)
    .from(calendarEvents)
    .where(
      and(
        preferredClass,
        uids.length === 0 ? sql`0` : inArray(classEventId, [...uids]),
      ),
    )
}

/** The uids of the rows the canonical detector reads as exams. */
export function examUidsOf(rows: readonly ExamRow[]): ReadonlySet<string> {
  const typed = new Set(
    rows.flatMap((row) => (isExamType(row.type) ? [row.uid] : [])),
  )
  return new Set(
    decodeSyncedEventRows(rows).accepted.flatMap((event) =>
      isExamCalendarEvent(event, typed) ? [event.identity.uid] : [],
    ),
  )
}

/** The subset of `uids` whose synced row reads as an exam. */
export const readExamEventUids = (
  uids: readonly string[],
): ReadonlySet<string> => examUidsOf(selectRows(uids).all())

/** The same, live. */
export function useExamEventUids(uids: readonly string[]): ReadonlySet<string> {
  const normalized = [...new Set(uids)].sort()
  const { data } = useLiveQuery(selectRows(normalized), [
    normalized.join("\u0000"),
  ])
  return examUidsOf(data ?? [])
}
