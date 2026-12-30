import {
  type ClassCopy,
  copyClass,
  type ExamMark,
  findClass,
  getClassMarkKey,
  indexTimetable,
  matchClassMarks,
  type MatchedMarks,
  type ShownClass,
  type Timetable,
  type TimetableClass,
} from "@timecalendar/client-core/classes"
import type { ClassMarkRow } from "../store/workspaceRows"
import type { CalendarEventData, WorkspaceState } from "../types"
import { MAX_CLASS_ID_LENGTH } from "./classId"
import { MAX_DISPLAYED_TITLE_LENGTH, MAX_TITLE_LENGTH } from "./longTitles"

// What the student marked on one class, hidden or exam, read with the shared
// rules: a mark follows its class when the school moves it.

/** A class of a saved calendar, with the id this browser gave the calendar. */
export type SchoolClass = CalendarEventData & { calendarId: string }

/** A class on a screen, or the copy of one: what an edit on it needs. */
export type MarkableClass = ShownClass & {
  /** The school's title, when `title` is the student's own. */
  originalTitle?: string
}

/** The class as the school gives it. */
export const asSchoolGives = ({
  uid,
  title,
  originalTitle,
  start,
  end,
  location,
  calendarId,
  hadTwin,
}: MarkableClass) => ({
  uid,
  title: originalTitle ?? title,
  start,
  end: end ?? null,
  location: location ?? null,
  calendarId: calendarId ?? null,
  ...(hadTwin === undefined ? {} : { hadTwin }),
})

type Calendars = readonly { id: string; token: string }[]

/** Every class of every calendar, those of a calendar switched off included. */
export const classesOf = (
  calendars: Calendars,
  timetables: WorkspaceState["eventCache"],
): SchoolClass[] =>
  calendars.flatMap(({ id, token }) =>
    (timetables[token]?.events ?? []).map((event) => ({
      ...event,
      calendarId: id,
    })),
  )

/** `calendars` is the whole saved list: a missing one counts as removed. */
export const readTimetable = (
  calendars: Calendars,
  timetables: WorkspaceState["eventCache"],
): Timetable<SchoolClass> =>
  indexTimetable(classesOf(calendars, timetables), calendars)

/**
 * The class of the timetable that `shown` is now: the screen can be older than a
 * refresh that moved it. `shown` itself when it is no longer there.
 */
export function findClassNow(
  shown: ReturnType<typeof asSchoolGives>,
  timetable: Timetable<SchoolClass>,
) {
  const now = findClass(copyClass(shown, timetable), timetable)?.events
  return (
    now?.find(({ calendarId }) => calendarId === shown.calendarId) ??
    now?.[0] ??
    shown
  )
}

/**
 * Whether another class has its title and its time now. Details that stay open
 * keep the answer: they then find their class again as its saved tasks do.
 */
export const hasTwin = (
  event: MarkableClass,
  calendars: Calendars,
  timetables: WorkspaceState["eventCache"],
) =>
  copyClass(asSchoolGives(event), readTimetable(calendars, timetables))?.hadTwin

export type CopiedMark = ClassMarkRow & { class: ClassCopy }

export const hasCopy = (mark: ClassMarkRow): mark is CopiedMark =>
  Boolean(mark.class)

export type ClassMarks = MatchedMarks<SchoolClass, CopiedMark>

const NO_MARKS: ClassMarks = {
  marked: [],
  notFound: [],
  marksOf: () => undefined,
}

const SURROGATE_OR_REPLACEMENT = /[\ud800-\udfff\ufffd]/

/**
 * O(1) UID fast-reject filter for a set of matched class marks. Returns `null`
 * if any marked UID contains surrogate/replacement characters where Unicode
 * repair could normalize distinct raw strings to the same class ID.
 */
export function buildUidFilter(
  marked: ClassMarks["marked"],
): ((uid: string) => boolean) | null {
  if (marked.length === 0) return () => false
  const exact = new Set<string>()
  const trimmed = new Set<string>()
  for (const { events } of marked) {
    for (const { uid } of events) {
      if (SURROGATE_OR_REPLACEMENT.test(uid)) return null
      exact.add(uid)
      trimmed.add(uid.trim())
    }
  }
  return (uid: string) => exact.has(uid) || trimmed.has(uid.trim())
}

/** Puts every mark on its class. Most students have none: nothing is read then. */
export function matchMarks(
  marks: readonly ClassMarkRow[],
  calendars: Calendars,
  timetables: WorkspaceState["eventCache"],
): ClassMarks {
  const copied = marks.filter(hasCopy)
  if (copied.length === 0) return NO_MARKS
  const matched = matchClassMarks(copied, readTimetable(calendars, timetables))
  const mayBeMarked = buildUidFilter(matched.marked)
  if (!mayBeMarked) return matched
  return {
    ...matched,
    marksOf: (event) =>
      mayBeMarked(event.uid) ? matched.marksOf(event) : undefined,
  }
}

/** The student's exam mark on one class; undefined when there is none. */
export type ExamOfClass = (event: TimetableClass) => ExamMark | null | undefined

const CUT_LENGTHS: readonly number[] = [
  MAX_CLASS_ID_LENGTH,
  MAX_DISPLAYED_TITLE_LENGTH,
  // Where the versions before cut the title in a timetable.
  2000,
  MAX_TITLE_LENGTH,
]
const mayBeCut = (text: string) =>
  text.endsWith("…") && CUT_LENGTHS.includes(text.length)

/**
 * Whether a copy can be made of this class. Its id has to be usable, and its
 * texts whole: a timetable that the version before saved holds them cut until
 * the next refresh, and a copy made from them would never find its class again.
 */
export const canCopy = ({ uid, title, start }: TimetableClass) =>
  !mayBeCut(uid) &&
  !mayBeCut(title) &&
  getClassMarkKey({ uid, title, start }) !== null
