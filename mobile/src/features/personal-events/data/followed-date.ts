import type {
  EventFormValues,
  EventTime,
} from "@timecalendar/client-core/events"
import { useEffect, useState } from "react"

import {
  type DateOnScreen,
  dateStillShown,
  isSamePlace,
  isStillThere,
  type PersonalEventRow,
  type StoredEvents,
  toDateOnScreen,
} from "./dates"
import { useStoredEventsOf } from "./hooks"
import { isMovedFrom, onMovedDate } from "./moved-dates"
import { isOnlyThisDate } from "./series-edits"
import { type PersonalEvent, rowToEvent } from "./types"
import { useWhenMissing } from "./use-when-missing"

// The one place that keeps a date of the student across time: the details, the form, the
// pick of the quick add and a question that a list asks all follow their date here.

/** A date to follow. Another object is another pick, also of the same date. */
export interface DateToFollow {
  date: DateOnScreen
}

/** A date that a screen shows already. */
export interface LastShown extends DateToFollow {
  /** It shows no more: nothing can be done with it. */
  isAway: boolean
}

interface Following extends LastShown {
  start: DateToFollow
  /** An edit of the student put it there, and the rows do not have it yet. */
  isMoved: boolean
  /**
   * It was missing for too long, and never comes back by itself: the student opens it
   * again. `wasChanged`: something of it still showed then.
   */
  gone: { wasChanged: boolean } | null
}

export interface FollowedDate extends Omit<Following, "start"> {
  /** The date as the database has it now. */
  row: PersonalEventRow | undefined
  /** Something of the date shows now, so the student can open it again. */
  isStillThere: boolean
  stored: StoredEvents
}

const begin = (start: DateToFollow): Following => ({
  start,
  date: start.date,
  isAway: false,
  isMoved: false,
  gone: null,
})

/** Where the date is after a read: the same object when nothing changed. */
function placeAfter(last: Following, row: PersonalEventRow | undefined) {
  if (!row) return last.isAway ? last : { ...last, isAway: true }
  const date = toDateOnScreen(rowToEvent(row))
  const isSame = !last.isAway && !last.isMoved && isSamePlace(date, last.date)
  return isSame ? last : { ...last, date, isAway: false, isMoved: false }
}

/** A read that is on its way, or that failed, says nothing. What is gone stays gone. */
function afterRead(
  last: Following | null,
  { stored, ready }: { stored: StoredEvents; ready: boolean },
  zone: string,
): { now: Following | null; row?: PersonalEventRow | undefined } {
  if (!last || !ready || last.gone) return { now: last }
  const mustBeSameMoment = last.isAway || last.isMoved
  const row = dateStillShown(stored, last.date, zone, mustBeSameMoment)
  return { now: placeAfter(last, row), row }
}

/** What is known of the date, with the edits of the student that moved it. */
function useFollowing(start: DateToFollow | null) {
  const [state, setState] = useState<Following | null>(null)
  useEffect(
    () =>
      onMovedDate((from, to) =>
        setState((current) =>
          current && !current.gone && isMovedFrom(current.date, from)
            ? { ...current, date: to, isAway: false, isMoved: true }
            : current,
        ),
      ),
    [],
  )
  const last = start && (state?.start === start ? state : begin(start))
  return { state, last, setState }
}

/**
 * Follows a date while other devices write, and through the edits of the student. No other
 * date ever takes its place: once it was missing, or moved by an edit of the student, only
 * the very same moment is found.
 */
export function useFollowedDate(
  start: DateToFollow | null,
  zone: string,
): FollowedDate | null {
  const { state, last, setState } = useFollowing(start)
  const { stored, ready } = useStoredEventsOf(last?.date.uid ?? "")
  const { now, row } = afterRead(last, { stored, ready }, zone)
  if (now !== state) setState(now)

  const isThere =
    now !== null && (!now.isAway || isStillThere(stored, now.date, zone))
  const missing = now?.isAway && !now.gone ? now.date : null
  useWhenMissing(missing, () =>
    setState((current) =>
      current && current.date === missing
        ? { ...current, gone: { wasChanged: isThere } }
        : current,
    ),
  )

  if (!now) return null
  const { date, isAway, isMoved, gone } = now
  return { date, isAway, isMoved, gone, row, isStillThere: isThere, stored }
}

/** The date of the form, followed while other devices write. */
export interface DateOfForm extends LastShown {
  /** The form never saves on it again. */
  isGone: boolean
  /** Nothing of the date is left: saving adds what the form has as a new event. */
  isDeleted: boolean
  /** Whether the form has to say that its changes are for this date alone. */
  isOnlyThisDate: boolean
}

export function useDateOfForm(
  event: PersonalEvent | undefined,
  opened: EventFormValues,
  time: EventTime,
  zone: string,
): DateOfForm | null {
  const [start] = useState(() => event && { date: toDateOnScreen(event) })
  const followed = useFollowedDate(start ?? null, zone)
  if (!start) return null
  if (!followed)
    return {
      ...start,
      isAway: false,
      isGone: false,
      isDeleted: false,
      isOnlyThisDate: false,
    }
  const { date, isAway, gone, row, stored } = followed
  return {
    date,
    isAway,
    isGone: gone !== null,
    isDeleted: gone !== null && !followed.isStillThere,
    isOnlyThisDate:
      row !== undefined && isOnlyThisDate(stored, date, zone, opened, time),
  }
}
