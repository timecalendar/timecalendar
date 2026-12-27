import { type Day, lastClassStart } from "@timecalendar/client-core/events"

import { calendarEvents, db, desc, eq } from "@/db"
import { readUserCalendars } from "@/features/calendar-sources/data"
import { getMarkBook } from "@/features/class-marks/data"
import { recordUnknownError } from "@/firebase"

import { dayKey } from "./day-key"
import { decodeSyncedEventRows } from "./event-decoder"
import { isVisibleCalendarEvent, visibilityOf } from "./events"

/** The newest class is nearly always one that the student sees: one read is enough. */
const ROWS_AT_ONCE = 50

/** The newest classes first, from the index: the others are not read. */
const selectNewestClasses = (skipped: number) =>
  db
    .select()
    .from(calendarEvents)
    .where(eq(calendarEvents.allDay, false))
    .orderBy(desc(calendarEvents.startsAt))
    .limit(ROWS_AT_ONCE)
    .offset(skipped)

/**
 * The day of the last class that the student sees, read without a wait. Null when there is
 * none, or when it cannot be read.
 */
export function readLastClassDay(zone: string): Day | null {
  try {
    const visibility = visibilityOf(getMarkBook().hidden, readUserCalendars())
    for (let skipped = 0; ; skipped += ROWS_AT_ONCE) {
      const rows = selectNewestClasses(skipped).all()
      const last = lastClassStart(
        decodeSyncedEventRows(rows).accepted.flatMap((event) =>
          isVisibleCalendarEvent(event, visibility)
            ? [{ ...event, start: event.startsAt.toISOString() }]
            : [],
        ),
      )
      if (last) return dayKey(last, zone)
      if (rows.length < ROWS_AT_ONCE) return null
    }
  } catch (error) {
    recordUnknownError(error, "Failed to read the last class")
    return null
  }
}
