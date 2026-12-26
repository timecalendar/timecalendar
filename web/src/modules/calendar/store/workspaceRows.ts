import {
  type ClassCopy,
  type ExamMark,
  getIdOnlyMarkKey,
} from "@timecalendar/client-core/classes"
import type { DateMark, DatedEvent } from "@timecalendar/client-core/events"
import { cutClassId } from "../business/classId"
import type { CalendarEventData } from "../types"

// The rows of the browser's own database: one row per item. In an item, a
// missing field was never set and `null` was cleared by the student.
// Subjects and class marks are emptied, never deleted.

export type CalendarRow = {
  /** The student's subscription: random, unlike the token the server knows. */
  id: string
  token: string
  name: string
  color: string
  visible: boolean
  /** The order in the list. */
  position: number
  schoolId?: string | null
  schoolName?: string | null
  lastSyncedAt?: string
  /** The last refresh that said that the server no longer has this calendar. */
  missingAt?: string | null
}

export type SubjectRow = {
  /**
   * The key that `subjectKeyOf` gave to the title, never normalised again.
   */
  key: string
  /** Whole, or cut at 300 characters by the versions before (`cutKeyOf`). */
  rawTitle?: string
  title?: string | null
  color?: string | null
  emoji?: string | null
  note?: string | null
  /** On every class of the subject. */
  exam?: ExamMark | null
  /** Every class of the subject is hidden. */
  hidden?: boolean | null
}

/**
 * What the student marked on one class. The key never changes: that of the class
 * as it was when marked, or that of its id alone for a mark made before copies.
 */
export type ClassMarkRow = {
  key: string
  /** The id of the class, cut at 300 characters (`cutClassId`). */
  uid: string
  /**
   * Written once, and never rewritten. A mark without one applies to every class
   * with its id, and only holds `exam`.
   */
  class?: ClassCopy
  exam?: ExamMark | null
  hidden?: boolean | null
}

/**
 * An event of the student's own. `repeat` and `partOf` are kept as they came: a newer
 * version may write a rule that this one does not know.
 */
export type PersonalEventRow = Pick<DatedEvent, "repeat" | "partOf"> & {
  id: string
  title: string
  color: string
  /** One field: a start never goes with the end of another edit. */
  time: { start: string; end: string }
  location?: string | null
  description?: string | null
  /** Set on the phone. Without one, the title says it. */
  exam?: ExamMark | null
}

/** One date of an event that repeats, which the student removed. Never deleted. */
export type DateMarkRow = DateMark & { id: string }

/** One thing to do for a class or an event of the student's own. */
export type TaskRow = {
  id: string
  /**
   * A copy of its class, never rewritten, or the id of its personal event. The id
   * of a class alone comes from a phone that did not know its class: it finds
   * none, until the student gives the task to one.
   */
  owner: ClassCopy | string | { classId: string }
  text: string
  done: boolean
  /** The order in the list: compared as a text, then by id. */
  position: string
}

/**
 * What the server last returned for a calendar. It can be fetched again. The id
 * and the title of a class are kept as received.
 */
export type TimetableRow = {
  token: string
  events: CalendarEventData[]
  syncedAt: string
  /**
   * The last classes of the calendar that this one replaces, until its first
   * refresh: the server cannot send them again.
   */
  ofReplaced?: true
}

/** One value of the store's own bookkeeping. */
export type MetaRow = { key: string; value: unknown }

/** What each table holds. */
export type WorkspaceRows = {
  calendars: CalendarRow
  subjects: SubjectRow
  classMarks: ClassMarkRow
  personalEvents: PersonalEventRow
  dateMarks: DateMarkRow
  tasks: TaskRow
  timetables: TimetableRow
  meta: MetaRow
}
export type WorkspaceTable = keyof WorkspaceRows

/** The tables of what can be computed or fetched again. */
export type SupportTable = "timetables" | "meta"
/** The tables of what the student did: every change to them is recorded. */
export type ItemTable = Exclude<WorkspaceTable, SupportTable>

export const TABLE_KEYS = {
  calendars: "id",
  subjects: "key",
  classMarks: "key",
  personalEvents: "id",
  dateMarks: "id",
  tasks: "id",
  timetables: "token",
  meta: "key",
} as const satisfies Record<WorkspaceTable, string>

export const WORKSPACE_TABLES = Object.keys(TABLE_KEYS) as WorkspaceTable[]

export const keyOf = (table: WorkspaceTable, row: object) =>
  (row as Record<string, unknown>)[TABLE_KEYS[table]] as string

const OF_THIS_BROWSER = "id:"

/** Whether a mark has a key of this browser: no account can take it. */
export const staysInBrowser = (markKey: string) =>
  markKey.startsWith(OF_THIS_BROWSER)

const HALF_CHARACTER = /[\ud800-\udfff]/u

/**
 * The mark of a class known by its id alone, whole or cut. Its key is the one
 * that an account gives it. An id that an account cannot use, for example one
 * above 512 bytes, keeps a key of this browser, so that the mark is not lost. So
 * does one that ends with half an emoji, where it was cut: an account reads
 * every half as the same character, and two marks would become one.
 */
export const classMarkOf = (classId: string): ClassMarkRow => {
  const uid = cutClassId(classId)
  const accountKey = HALF_CHARACTER.test(uid) ? null : getIdOnlyMarkKey(uid)
  return { key: accountKey ?? `${OF_THIS_BROWSER}${uid}`, uid }
}
