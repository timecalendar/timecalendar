import type {
  EventFormValues,
  EventTime,
} from "@timecalendar/client-core/events"

import { db, personalEvents, useLiveQuery } from "@/db"

import {
  datesForTasks,
  datesInRange,
  dateStillShown,
  eventAtDate,
  hasOtherTexts,
  type LastShown,
  listDates,
  nextDates,
  type PersonalEventRow,
  storedEvents,
} from "./dates"
import {
  selectDateMarks,
  selectPersonalEventRow,
  selectPersonalEventRowsInRange,
} from "./repository"
import { isOnlyThisDate } from "./series-edits"
import { type PersonalEvent, rowToEvent } from "./types"

// Reactive reads over the seam's useLiveQuery (re-exported from @/db, never a direct
// drizzle-orm import, D5): they draw their screen again when personal_events changes.
// The dates are computed after the last hook, from texts and numbers: the React Compiler
// then keeps them until a row changes, or the date that was asked.

/** The events of a read with the removed dates of their series. */
function useStoredEvents({
  data,
  error,
  updatedAt,
}: {
  data: readonly PersonalEventRow[]
  error: Error | undefined
  updatedAt: Date | undefined
}) {
  const marks = useLiveQuery(selectDateMarks())
  return {
    stored: storedEvents(data, marks.data),
    error: error ?? marks.error,
    // A date that was removed never shows for a moment.
    ready: updatedAt !== undefined && marks.updatedAt !== undefined,
    revision: `${updatedAt?.getTime() ?? "pending"}:${marks.updatedAt?.getTime() ?? "pending"}`,
  }
}

/**
 * Every event once, for the search. A series is at its next date, and its tasks can be on
 * another one: `taskRows` has every date that a task can be on.
 */
export function usePersonalEventRows(now: Date) {
  const { stored, error, ready } = useStoredEvents(
    useLiveQuery(db.select().from(personalEvents)),
  )
  return {
    rows: nextDates(stored, now, hasOtherTexts),
    taskRows: datesForTasks(stored),
    error,
    ready,
  }
}

/** Every event once, for the list of the student. */
export function usePersonalEvents(now: Date): PersonalEvent[] {
  const { stored } = useStoredEvents(
    useLiveQuery(db.select().from(personalEvents)),
  )
  return listDates(stored, now).map(rowToEvent)
}

export function usePersonalEventRowsInRange(range: { from: Date; to: Date }) {
  const fromIso = range.from.toISOString()
  const toIso = range.to.toISOString()
  const { stored, error, ready, revision } = useStoredEvents(
    useLiveQuery(selectPersonalEventRowsInRange(range), [
      `personal:${fromIso}:${toIso}`,
    ]),
  )
  return {
    rows: datesInRange(stored, {
      from: new Date(fromIso),
      to: new Date(toIso),
    }),
    stored,
    error,
    ready,
    revision,
  }
}

/**
 * The event that a link names, at its date. Once a screen shows it, `last` is that date:
 * the read finds it again, or nothing.
 */
export function usePersonalEventRow(
  uid: string | undefined,
  day: string | undefined,
  last?: LastShown,
) {
  const own = last?.uid ?? uid
  const { stored, error, ready } = useStoredEvents(
    useLiveQuery(selectPersonalEventRow([uid ?? "", own ?? ""]), [uid, own]),
  )
  const date = { uid: uid ?? "", day }
  return {
    row: last ? dateStillShown(stored, date, last) : eventAtDate(stored, date),
    error,
    ready,
  }
}

/** Whether the form has to say that its changes are for this date alone. */
export function useIsOnlyThisDate(
  date: PersonalEvent | undefined,
  opened: EventFormValues,
  time: EventTime,
  zone: string,
): boolean {
  const { stored } = useStoredEvents(
    useLiveQuery(selectPersonalEventRow(date?.uid ?? ""), [date?.uid]),
  )
  return (
    date !== undefined &&
    isOnlyThisDate(stored, { uid: date.uid, day: date.day, zone }, opened, time)
  )
}
