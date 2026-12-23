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
  schoolId?: string
  schoolName?: string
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
  /** Every class of the subject is an exam, or none is. */
  exam?: boolean | null
  /** The key this subject had while long titles were cut (`cutSubjects.ts`). */
  cutKey?: string
}

export type ClassMarkRow = {
  key: string
  /** The class's id in the school's file, in its `markedClassId` form. */
  uid: string
  exam?: boolean | null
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

/** The tables of what the student did: every change to them is recorded. */
export type ItemRows = {
  calendars: CalendarRow
  subjects: SubjectRow
  classMarks: ClassMarkRow
}

/** The tables of what can be computed or fetched again. */
export type SupportRows = {
  timetables: TimetableRow
  meta: MetaRow
}

export type WorkspaceRows = ItemRows & SupportRows
export type ItemTable = keyof ItemRows
export type SupportTable = keyof SupportRows
export type WorkspaceTable = keyof WorkspaceRows

export const TABLE_KEYS = {
  calendars: "id",
  subjects: "key",
  classMarks: "key",
  timetables: "token",
  meta: "key",
} as const satisfies Record<WorkspaceTable, string>

/**
 * The key of a mark made before a mark keeps a copy of its class: the class's
 * id alone.
 */
export const classMarkKey = (uid: string) => `id:${uid}`
