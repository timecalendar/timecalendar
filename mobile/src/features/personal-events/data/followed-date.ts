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
  /** A class of the school: it is known by its id, and found in the list of the screen. */
  isClass?: boolean | undefined
}

/** What a list offers. */
export type DatesOfList = readonly DateToFollow[]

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
  ...start,
  start,
  isAway: false,
  isMoved: false,
  gone: null,
})

/** What a read says of the dates. */
interface Read {
  stored: StoredEvents
  ready: boolean
  list: DatesOfList | undefined
  zone: string
}

interface Found {
  date: DateOnScreen
  row?: PersonalEventRow
}

/**
 * Where the date is now, on a screen that shows all dates or in its list. What was missing,
 * or moved by an edit of the student, is found at the very same moment alone.
 */
function findNow(
  { date: last, isClass }: Following,
  { stored, list, zone }: Read,
  mustBeSameMoment: boolean,
): Found | undefined {
  if (isClass) {
    const now = list?.find((one) => one.isClass && one.date.uid === last.uid)
    const isSameMoment =
      now?.date.startsAt.getTime() === last.startsAt.getTime()
    return now && (isSameMoment || !mustBeSameMoment) ? now : undefined
  }
  const row = dateStillShown(stored, last, zone, mustBeSameMoment)
  if (!row) return undefined
  const date = toDateOnScreen(rowToEvent(row))
  const isListed =
    !list ||
    list.some(
      (one) =>
        !one.isClass && one.date.uid === date.uid && one.date.day === date.day,
    )
  return isListed ? { date, row } : undefined
}

/**
 * Where the date is after a read: the same object when nothing changed. One that was
 * missing stays so until its wait ends.
 */
function afterRead(last: Following, found: Found | undefined): Following {
  if (last.isAway) return last
  if (!found) return { ...last, isAway: true }
  const isSame = !last.isMoved && isSamePlace(found.date, last.date)
  return isSame ? last : { ...last, date: found.date, isMoved: false }
}

/** Whether the student can open the date again, or pick it again in the list. */
function isStillOffered(now: Following, read: Read): boolean {
  if (now.isClass || !isStillThere(read.stored, now.date, read.zone))
    return false
  // An event that is over is not in the list any more.
  const isInList = findNow(now, read, false) !== undefined
  const isStored = findNow(now, { ...read, list: undefined }, false)
  return isInList || !isStored
}

/** What is known of the date, with the edits of the student that moved it. */
function useFollowing(start: DateToFollow | null) {
  const [state, setState] = useState<Following | null>(null)
  useEffect(
    () =>
      onMovedDate((from, to) =>
        setState((current) =>
          current &&
          !current.gone &&
          !current.isClass &&
          isMovedFrom(current.date, from)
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
 * the very same moment is found. A screen that offers some dates alone gives its `list`: a
 * date that is not in it is missing.
 */
export function useFollowedDate(
  start: DateToFollow | null,
  zone: string,
  list?: DatesOfList,
): FollowedDate | null {
  const { state, last, setState } = useFollowing(start)
  const { stored, ready } = useStoredEventsOf(last?.date.uid ?? "")
  const read = { stored, ready, list, zone }
  // A read that is on its way, or that failed, says nothing. What is gone stays gone.
  const isRead = last !== null && ready && !last.gone
  const found = isRead
    ? findNow(last, read, last.isAway || last.isMoved)
    : undefined
  const now = isRead ? afterRead(last, found) : last
  if (now !== state) setState(now)

  const isThere = now !== null && (!now.isAway || isStillOffered(now, read))
  const missing = now?.isAway && !now.gone ? now.date : null
  useWhenMissing(missing, found !== undefined, (isTooLate) =>
    setState((current) => {
      if (!current || current.date !== missing) return current
      if (isTooLate) return { ...current, gone: { wasChanged: isThere } }
      if (!found) return current
      return { ...current, date: found.date, isAway: false, isMoved: false }
    }),
  )

  if (!now) return null
  const { start: _, ...followed } = now
  const row = now.isAway ? undefined : found?.row
  return { ...followed, row, isStillThere: isThere, stored }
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
