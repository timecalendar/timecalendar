import { db, personalEvents, useLiveQuery } from "@/db"

import {
  datesInRange,
  eventAtDate,
  hasOtherTexts,
  listDates,
  nextDates,
  storedEvents,
} from "./dates"
import {
  selectPersonalEventRow,
  selectPersonalEventRowsInRange,
} from "./repository"
import { type PersonalEvent, rowToEvent } from "./types"

// Reactive reads over the seam's useLiveQuery (re-exported from @/db, never a direct
// drizzle-orm import, D5): they draw their screen again when personal_events changes.
// The dates are computed after the last hook, from texts and numbers: the React Compiler
// then keeps them until a row changes, or the date that was asked.

/** Every event once, for the search. A series is at its next date. */
export function usePersonalEventRows(now: Date) {
  const result = useLiveQuery(db.select().from(personalEvents))
  return {
    rows: nextDates(storedEvents(result.data), now, hasOtherTexts),
    error: result.error,
    ready: result.updatedAt !== undefined,
  }
}

/** Every event once, for the list of the student. */
export function usePersonalEvents(now: Date): PersonalEvent[] {
  const { data } = useLiveQuery(db.select().from(personalEvents))
  return listDates(storedEvents(data), now).map(rowToEvent)
}

export function usePersonalEventRowsInRange(range: { from: Date; to: Date }) {
  const fromIso = range.from.toISOString()
  const toIso = range.to.toISOString()
  const result = useLiveQuery(selectPersonalEventRowsInRange(range), [
    `personal:${fromIso}:${toIso}`,
  ])
  const stored = storedEvents(result.data)
  return {
    rows: datesInRange(stored, {
      from: new Date(fromIso),
      to: new Date(toIso),
    }),
    stored,
    error: result.error,
    ready: result.updatedAt !== undefined,
    revision: `${result.updatedAt?.getTime() ?? "pending"}`,
  }
}

/** The event that a link names, at its date. */
export function usePersonalEventRow(
  uid: string | undefined,
  day: string | undefined,
) {
  const result = useLiveQuery(selectPersonalEventRow(uid ?? ""), [uid])
  return {
    row: eventAtDate(storedEvents(result.data), { uid: uid ?? "", day }),
    error: result.error,
    ready: result.updatedAt !== undefined,
  }
}
