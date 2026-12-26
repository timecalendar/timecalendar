import type {
  EventFormValues,
  EventTime,
} from "@timecalendar/client-core/events"
import { useState } from "react"

import { db, personalEvents, useLiveQuery } from "@/db"

import {
  datesForTasks,
  datesInRange,
  type DateOnScreen,
  dateStillShown,
  eventAtDate,
  hasOtherTexts,
  isSamePlace,
  isStillThere,
  listDates,
  nextDates,
  type PersonalEventRow,
  storedEvents,
  toDateOnScreen,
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

/** A date that a screen shows already. */
export interface LastShown {
  date: DateOnScreen
  /** It was missing at the last look: only the very same one can come back. */
  isAway: boolean
}

/** With the clock of the student, which only a screen can ask the settings for. */
export interface FollowedDate extends LastShown {
  zone: string
}

/**
 * The event that a link names, at its date. Once a screen shows it, `last` is that date:
 * the read finds it again, or nothing. `isStillThere`: something of it still shows, and the
 * student can open it again.
 */
export function usePersonalEventRow(
  uid: string | undefined,
  day: string | undefined,
  last?: FollowedDate,
) {
  const id = last?.date.uid ?? uid ?? ""
  const { stored, error, ready } = useStoredEvents(
    useLiveQuery(selectPersonalEventRow(id), [id]),
  )
  const row = last
    ? dateStillShown(stored, last.date, last.zone, last.isAway)
    : eventAtDate(stored, { uid: id, day })
  return {
    row,
    isStillThere:
      row !== undefined ||
      (last !== undefined && isStillThere(stored, last.date, last.zone)),
    error,
    ready,
  }
}

/** The date of the form, followed while other devices write. */
export interface DateOfForm {
  date: DateOnScreen
  /** The date shows no more: nothing can be saved on it. */
  isAway: boolean
  /** Whether the form has to say that its changes are for this date alone. */
  isOnlyThisDate: boolean
}

export function useDateOfForm(
  event: PersonalEvent | undefined,
  opened: EventFormValues,
  time: EventTime,
  zone: string,
): DateOfForm | null {
  const [last, setLast] = useState<LastShown | null>(() =>
    event ? { date: toDateOnScreen(event), isAway: false } : null,
  )
  const id = last?.date.uid ?? ""
  const { stored, ready } = useStoredEvents(
    useLiveQuery(selectPersonalEventRow(id), [id]),
  )
  if (!last) return null
  if (!ready) return { ...last, isOnlyThisDate: false }
  const row = dateStillShown(stored, last.date, zone, last.isAway)
  const date = row ? toDateOnScreen(rowToEvent(row)) : last.date
  const isAway = row === undefined
  if (isAway !== last.isAway || !isSamePlace(date, last.date))
    setLast({ date, isAway })
  return {
    date,
    isAway,
    isOnlyThisDate: !isAway && isOnlyThisDate(stored, date, zone, opened, time),
  }
}
