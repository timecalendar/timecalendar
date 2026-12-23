import {
  getIdOnlyMarkKey,
  type ExamMark,
} from "@timecalendar/client-core/classes"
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
}

export type SubjectRow = {
  /** The subject key, stored as it was computed and never normalised again. */
  key: string
  rawTitle?: string
  title?: string | null
  color?: string | null
  emoji?: string | null
  note?: string | null
  /** On every class of the subject. */
  exam?: ExamMark | null
  /** The key this subject had while long titles were cut (`cutItems.ts`). */
  cutKey?: string
}

export type ClassMarkRow = {
  key: string
  /**
   * The id of the class as the school gives it. In a mark that comes from the
   * old block it may be trimmed, and cut at 300 characters.
   */
  uid: string
  exam?: ExamMark | null
  /** The key this mark had while long ids were cut (`cutItems.ts`). */
  cutKey?: string
}

/**
 * What the server last returned for a calendar. It can be fetched again. The id
 * and the title of a class are kept as received.
 */
export type TimetableRow = {
  token: string
  events: CalendarEventData[]
  syncedAt: string
}

/** One value of the store's own bookkeeping. */
export type MetaRow = { key: string; value: unknown }

/** What each table holds. */
export type WorkspaceRows = {
  calendars: CalendarRow
  subjects: SubjectRow
  classMarks: ClassMarkRow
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
  timetables: "token",
  meta: "key",
} as const satisfies Record<WorkspaceTable, string>

export const keyOf = (table: WorkspaceTable, row: object) =>
  (row as Record<string, unknown>)[TABLE_KEYS[table]] as string

/**
 * The key of a mark known by the id of its class alone, which is the one an
 * account gives it. An id that an account cannot use, for example a longer one,
 * keeps a key of this browser, so that the student does not lose the mark.
 */
export const classMarkKey = (uid: string): string =>
  getIdOnlyMarkKey(uid) ?? `id:${uid.trim()}`
