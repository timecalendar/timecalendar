import { useSyncExternalStore } from "react"

import {
  dateMarks,
  db,
  personalEvents,
  subscribeToTableChanges,
  trackTableChanges,
  useLiveQuery,
} from "@/db"

import {
  datesForTasks,
  datesInRange,
  eventAtDate,
  hasOtherTexts,
  listDates,
  type MarkedDay,
  markedDays,
  nextDates,
  type PersonalEventRow,
  storedEvents,
} from "./dates"
import {
  selectDateMarks,
  selectPersonalEventRow,
  selectPersonalEventRowsInRange,
} from "./repository"
import { type PersonalEvent, rowToEvent } from "./types"

// Reactive reads over the seam's useLiveQuery (re-exported from @/db, never a direct
// drizzle-orm import, D5): they draw their screen again when personal_events changes.
// The dates are computed after the last hook, from texts and numbers: the React Compiler
// then keeps them until a row changes, or the date that was asked.

type DateMarkRow = typeof dateMarks.$inferSelect

interface DateMarksSnapshot {
  data: readonly DateMarkRow[]
  ready: boolean
  error: Error | undefined
  revision: string
}

const EMPTY_DATE_MARKS: readonly DateMarkRow[] = []

const dateMarksListeners = new Set<() => void>()
let unsubscribeDateMarks: (() => void) | undefined
let dateMarksTableRevision: (() => number) | undefined
let cachedDateMarks: DateMarksSnapshot | undefined
let cachedDateMarksRevision: number | undefined
let notifyDateMarksOnAttach = false
let dateMarksSeq = 0

function currentDateMarksRevision(): number {
  dateMarksTableRevision ??= trackTableChanges([dateMarks])
  return dateMarksTableRevision()
}

function readDateMarksSnapshot(): DateMarksSnapshot {
  try {
    const data = selectDateMarks().all()
    dateMarksSeq += 1
    return {
      data,
      ready: true,
      error: undefined,
      revision: String(dateMarksSeq),
    }
  } catch (error) {
    return {
      data: EMPTY_DATE_MARKS,
      ready: false,
      error: error instanceof Error ? error : new Error(String(error)),
      revision: "pending",
    }
  }
}

function getDateMarksSnapshot(): DateMarksSnapshot {
  const revision = currentDateMarksRevision()
  if (
    cachedDateMarks === undefined ||
    (dateMarksListeners.size === 0 && cachedDateMarksRevision !== revision)
  ) {
    cachedDateMarks = readDateMarksSnapshot()
    cachedDateMarksRevision = revision
  }
  return cachedDateMarks
}

function refreshDateMarks(): void {
  const revision = currentDateMarksRevision()
  cachedDateMarks = readDateMarksSnapshot()
  cachedDateMarksRevision = revision
  for (const listener of [...dateMarksListeners]) listener()
}

function subscribeDateMarks(listener: () => void): () => void {
  const isFirst = dateMarksListeners.size === 0
  dateMarksListeners.add(listener)
  if (isFirst) {
    unsubscribeDateMarks = subscribeToTableChanges(
      [dateMarks],
      refreshDateMarks,
    )
    if (
      cachedDateMarks === undefined ||
      cachedDateMarksRevision !== currentDateMarksRevision()
    ) {
      refreshDateMarks()
      if (dateMarksListeners.size > 0) {
        notifyDateMarksOnAttach = true
        queueMicrotask(() => {
          notifyDateMarksOnAttach = false
        })
      }
    }
  } else if (notifyDateMarksOnAttach) {
    listener()
  }
  return () => {
    dateMarksListeners.delete(listener)
    if (dateMarksListeners.size > 0) return
    unsubscribeDateMarks?.()
    unsubscribeDateMarks = undefined
    cachedDateMarks = undefined
    cachedDateMarksRevision = undefined
    notifyDateMarksOnAttach = false
  }
}

function useDateMarksStoreSnapshot(): DateMarksSnapshot {
  return useSyncExternalStore(subscribeDateMarks, getDateMarksSnapshot)
}

function useDateMarksLiveQuerySnapshot(): DateMarksSnapshot {
  const marks = useLiveQuery(selectDateMarks())
  return {
    data: marks.data,
    ready: marks.updatedAt !== undefined,
    error: marks.error,
    revision: String(marks.updatedAt?.getTime() ?? "pending"),
  }
}

// Share one date_marks read and table-change subscription across every mounted
// personal-event consumer on Home/Widgets/Reminders, while keeping partial @/db
// unit test mocks working via useLiveQuery.
const useSharedDateMarksSnapshot: () => DateMarksSnapshot =
  typeof db?.select === "function" &&
  typeof subscribeToTableChanges === "function" &&
  typeof trackTableChanges === "function"
    ? useDateMarksStoreSnapshot
    : useDateMarksLiveQuerySnapshot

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
  const marks = useSharedDateMarksSnapshot()
  return {
    stored: storedEvents(data, marks.data),
    error: error ?? marks.error,
    // A date that was removed never shows for a moment.
    ready: updatedAt !== undefined && marks.ready,
    revision: `${updatedAt?.getTime() ?? "pending"}:${marks.revision}`,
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

/** What became of each date that has a mark, and its day, by the id of the mark. */
export function useMarkedDays(): ReadonlyMap<string, MarkedDay> {
  const events = useLiveQuery(db.select().from(personalEvents))
  const marks = useSharedDateMarksSnapshot()
  return markedDays(events.data, marks.data)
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

/** The event with its whole family, as every date of it needs. */
export const useStoredEventsOf = (id: string) =>
  useStoredEvents(useLiveQuery(selectPersonalEventRow(id), [id]))

/** The event that a link names, at its date. */
export function usePersonalEventRow(
  uid: string | undefined,
  day: string | undefined,
) {
  const id = uid ?? ""
  const { stored, error, ready } = useStoredEventsOf(id)
  return { row: eventAtDate(stored, { uid: id, day }), error, ready }
}
