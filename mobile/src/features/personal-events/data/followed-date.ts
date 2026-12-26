import type { EventFormValues } from "@timecalendar/client-core/events"
import { useEffect, useEffectEvent, useState } from "react"

import {
  type DateOnScreen,
  dateOfRow,
  dateStillShown,
  isSamePlace,
  isSeriesThere,
  isStillThere,
  type PersonalEventRow,
  type StoredEvents,
  studentClock,
  toDateOnScreen,
} from "./dates"
import { useStoredEventsOf } from "./hooks"
import { isMovedFrom, onMovedDate } from "./moved-dates"
import { type DateInRows, findInRows, readInRows } from "./repeat-form"
import { formValuesOf, type PersonalEvent, rowToEvent } from "./types"
import { useWhenMissing } from "./use-when-missing"

// The one place that keeps a date of the student across time: the details, the form, the
// pick of the quick add and a question that a list asks all follow their date here.

/** A date to follow. Another object is another pick, also of the same date. */
export interface DateToFollow {
  date: DateOnScreen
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

/** The row of the list that has this date, whatever its hour. */
const rowOfList = (list: DatesOfList | undefined, date: DateOnScreen) =>
  list?.find((one) => one.date.uid === date.uid && one.date.day === date.day)

/**
 * What the list alone says: only whether the date is missing. It never moves the date, whose
 * name can stand on another day by now.
 */
function findInList(
  { date: last }: Following,
  { list, zone }: Read,
  mustBeSameMoment: boolean,
): Found | undefined {
  const now = rowOfList(list, last)
  if (!now) return undefined
  const { startsAt } = now.date
  const isSameMoment = startsAt.getTime() === last.startsAt.getTime()
  const isSameDay = studentClock(zone).isSameDay(startsAt, last.startsAt)
  const isThere = isSameMoment || (!mustBeSameMoment && isSameDay)
  return isThere ? { date: last } : undefined
}

/**
 * Where the date is now, on a screen that shows all dates or in its list. What was missing,
 * or moved by an edit of the student, is found at the very same moment alone. The list
 * speaks by itself while the read of the event is not there.
 */
function findNow(
  following: Following,
  read: Read,
  mustBeSameMoment: boolean,
): Found | undefined {
  const { stored, ready, list, zone } = read
  if (!ready) return findInList(following, read, mustBeSameMoment)
  const last = following.date
  const row = dateStillShown(stored, last, zone, mustBeSameMoment)
  if (!row) return undefined
  const date = dateOfRow(row)
  return !list || rowOfList(list, date) ? { date, row } : undefined
}

const isSameName = (a: DateOnScreen["partOf"], b: DateOnScreen["partOf"]) =>
  a?.event === b?.event && a?.day === b?.day

/**
 * Where the date is after a read: the same object when nothing changed. One that was
 * missing stays so until its wait ends.
 */
function afterRead(last: Following, found: Found | undefined): Following {
  if (last.isAway) return last
  if (!found) return { ...last, isAway: true }
  const isSame =
    !last.isMoved &&
    isSamePlace(found.date, last.date) &&
    isSameName(found.date.partOf, last.date.partOf)
  return isSame ? last : { ...last, date: found.date, isMoved: false }
}

/**
 * Where the date is now. A read that is on its way, or that failed, says nothing: the list
 * alone then does. What is gone stays gone.
 */
function readNow(
  last: Following,
  read: Read,
): { now: Following; found: Found | undefined } {
  if (last.gone || (!read.ready && !read.list))
    return { now: last, found: undefined }
  const found = findNow(last, read, last.isAway || last.isMoved)
  return { now: afterRead(last, found), found }
}

/** Where a date that was missing is, once its wait ended. */
function afterWait(
  last: Following,
  found: Found | undefined,
  isTooLate: boolean,
  isThere: boolean,
): Following {
  if (isTooLate) return { ...last, gone: { wasChanged: isThere } }
  if (!found) return last
  return { ...last, date: found.date, isAway: false, isMoved: false }
}

/** Whether the student can open the date again, or pick it again in the list. */
function isStillOffered(now: Following, read: Read): boolean {
  if (!read.ready) return rowOfList(read.list, now.date) !== undefined
  if (!isStillThere(read.stored, now.date, read.zone)) return false
  // An event that is over is not in the list any more.
  const isInList = findNow(now, read, false) !== undefined
  const isStored = findNow(now, { ...read, list: undefined }, false)
  return isInList || !isStored
}

/**
 * Where the date is after an edit of the student that moved it. A date that came back too
 * late stays gone, also when the student edits it before the screen could say so.
 */
function afterMove(
  last: Following,
  from: DateOnScreen,
  to: DateOnScreen,
  isTooLate: boolean,
): Following {
  if (last.gone || !isMovedFrom(last.date, from)) return last
  return isTooLate
    ? { ...last, date: to, isAway: true, gone: { wasChanged: true } }
    : { ...last, date: to, isAway: false, isMoved: true }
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
  const [state, setState] = useState<Following | null>(null)
  const last = start && (state?.start === start ? state : begin(start))
  const { stored, ready } = useStoredEventsOf(last?.date.uid ?? "")
  const read = { stored, ready, list, zone }
  const { now, found } = last
    ? readNow(last, read)
    : { now: null, found: undefined }
  if (now !== state) setState(now)

  const isThere = now !== null && (!now.isAway || isStillOffered(now, read))
  const missing = now?.isAway && !now.gone ? now.date : null
  const isTooLateNow = useWhenMissing(
    missing,
    found !== undefined,
    (isTooLate) =>
      setState((current) =>
        current && current.date === missing
          ? afterWait(current, found, isTooLate, isThere)
          : current,
      ),
  )
  const move = useEffectEvent((from: DateOnScreen, to: DateOnScreen) => {
    const isTooLate = isTooLateNow()
    setState((current) => current && afterMove(current, from, to, isTooLate))
  })
  useEffect(() => onMovedDate((from, to) => move(from, to)), [])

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
  /** Its series is there without it now. */
  hasOtherDates: boolean
  /**
   * Its series was there without it, at once or later: the form is the one of a new event.
   * Also when the rest of the series goes away.
   */
  isNewEvent: boolean
  /** The date with its series, as the rows had it last. */
  inRows: DateInRows | null
  /** What the event had there. Null before the first read. */
  values: EventFormValues | null
}

/** What the form keeps of its date from one read to the next. */
interface Kept extends Pick<DateOfForm, "inRows" | "values" | "isNewEvent"> {
  from: { stored: StoredEvents; date: DateOnScreen } | null
}

const isSameRead = (a: StoredEvents, b: StoredEvents): boolean =>
  a.rows === b.rows &&
  a.marks.length === b.marks.length &&
  a.marks.every((mark, index) => {
    const other = b.marks[index]
    return (
      mark.hidden === other?.hidden &&
      mark.date.event === other.date.event &&
      mark.date.day === other.date.day
    )
  })

export function useDateOfForm(
  event: PersonalEvent | undefined,
  zone: string,
): DateOfForm | null {
  const [start] = useState(() => event && { date: toDateOnScreen(event) })
  const [kept, setKept] = useState<Kept>(() => ({
    from: null,
    inRows: start ? readInRows(start.date, zone) : null,
    values: null,
    isNewEvent: false,
  }))
  const followed = useFollowedDate(start ?? null, zone)
  if (!start) return null
  const { inRows, values, isNewEvent } = kept
  if (!followed)
    return {
      ...start,
      isAway: false,
      isGone: false,
      isDeleted: false,
      hasOtherDates: false,
      isNewEvent,
      inRows,
      values,
    }
  const { date, isAway, gone, row, stored } = followed
  const isDeleted = gone !== null && !followed.isStillThere
  const hasOtherDates = isDeleted && isSeriesThere(stored, date)
  const { from } = kept
  const isRead = from?.date === date && isSameRead(from.stored, stored)
  if (row && !isRead)
    setKept({
      ...kept,
      from: { stored, date },
      inRows: findInRows(stored, date, zone) ?? inRows,
      values: formValuesOf(rowToEvent(row)),
    })
  else if (hasOtherDates && !isNewEvent) setKept({ ...kept, isNewEvent: true })
  return {
    date,
    isAway,
    isGone: gone !== null,
    isDeleted,
    hasOtherDates,
    isNewEvent,
    inRows,
    values,
  }
}
