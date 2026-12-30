import type { ExamOverridesSet } from "@timecalendar/client-core/exams"
import { useSyncExternalStore } from "react"

import {
  calendarEvents,
  classMarks,
  db,
  personalEvents,
  placeLearned,
  type StudentEdit,
  subjectOverrides,
  subscribeToTableChanges,
  trackTableChanges,
  type Transaction,
  userCalendars,
  writeStudentEdits,
} from "@/db"
import {
  loadTimetable,
  readTimetable,
  refreshTimetable,
  type StudentTimetable,
} from "@/features/event-checklists/data/timetable"
import {
  type DateToHold,
  holdDate,
  refuseManyDates,
  tellAfter,
} from "@/features/personal-events/data"
import { recordUnknownError } from "@/firebase"

import { buildMarkBook, emptyMarkBook, type MarkBook } from "./book"
import { saveMarks } from "./copies"
import {
  type MarkRows,
  type PlacedMarks,
  placeMarks,
  readMarkRows,
} from "./match"
import type { HiddenEventsSet } from "./types"

/** What takes one action back. It goes to `undoMarks` whole. */
export type MarkUndo = readonly StudentEdit[]

// One answer for the whole app, made after a change of the database and never while a
// screen draws. It is made again at once after a refresh of the timetable and after an
// edit, before any screen can read the new classes: nobody sees a class without its mark.

const TABLES = [
  classMarks,
  subjectOverrides,
  personalEvents,
  calendarEvents,
  userCalendars,
]

/** What the book was made from. */
interface Source {
  rows: MarkRows
  placed: PlacedMarks | null
  /** The rows as text, to tell a change from a repeated signal. */
  text: string
}

let book = emptyMarkBook()
let source: Source | undefined
let isConnected = false
const listeners = new Set<() => void>()
let timetableRevision: (() => number) | undefined
let savedTimetable:
  | { revision: number; timetable: StudentTimetable }
  | undefined

function currentTimetableRevision(): number {
  timetableRevision ??= trackTableChanges([calendarEvents, userCalendars])
  return timetableRevision()
}

function readCurrentTimetable(): StudentTimetable {
  if (
    savedTimetable !== undefined &&
    savedTimetable.revision === currentTimetableRevision()
  )
    return savedTimetable.timetable
  savedTimetable = undefined
  return readTimetable()
}

const textOf = ({ classes, subjects, events }: MarkRows): string =>
  JSON.stringify([classes, [...subjects.values()], [...events]])

/** Most students marked nothing: their timetable is not read for it. */
const needsTimetable = ({ classes, subjects }: MarkRows): boolean =>
  classes.length > 0 || [...subjects.values()].some(({ hidden }) => hidden)

/**
 * The screens that show the classes read them again one after the other. Until they all
 * did, one may still show a class that just left: it keeps the marks it had, until
 * other classes leave. Its id is on no class any more, so it marks nothing else.
 */
function keepLeavingClasses(
  next: MarkBook,
  before: StudentTimetable,
  now: StudentTimetable,
): void {
  const hasLeft = (uid: string) => !now.classes.has(uid)
  const isNewLeave = [...before.classes.keys()].some(hasLeft)
  const keep = (from: readonly string[], to: string[]) => {
    const known = new Set(to)
    for (const uid of from)
      if (
        !known.has(uid) &&
        hasLeft(uid) &&
        (!isNewLeave || before.classes.has(uid))
      )
        to.push(uid)
  }
  const isEvent = (uid: string) => source?.rows.events.has(uid) === true
  const classesOf = (uids: readonly string[]) =>
    uids.filter((uid) => !isEvent(uid))
  keep(book.hidden.uidHiddenEvents, next.hidden.uidHiddenEvents)
  keep(classesOf(book.exams.forcedUids), next.exams.forcedUids)
  keep(classesOf(book.exams.dismissedUids), next.exams.dismissedUids)
}

const reuse = <T extends HiddenEventsSet | ExamOverridesSet>(
  before: T,
  next: T,
): T => (JSON.stringify(before) === JSON.stringify(next) ? before : next)

/** Reads the marks as they are now. Throws when the database cannot be read. */
function read(
  loadToday: () => StudentTimetable = readCurrentTimetable,
): Source {
  const rows = readMarkRows(db)
  const text = textOf(rows)
  const today = needsTimetable(rows) ? loadToday() : null
  const isSame =
    source?.text === text && (source.placed?.timetable ?? null) === today
  if (source && isSame) return source

  const placed = today && placeMarks(rows, today)
  const next = buildMarkBook(rows, placed)
  const before = source?.placed?.timetable
  if (before && placed && before !== today)
    keepLeavingClasses(next, before, placed.timetable)
  book = {
    ...next,
    hidden: reuse(book.hidden, next.hidden),
    exams: reuse(book.exams, next.exams),
  }
  source = { rows, placed, text }
  for (const listener of listeners) listener()
  return source
}

function refresh(loadToday?: () => StudentTimetable): void {
  try {
    read(loadToday)
  } catch (error) {
    // The marks already shown stay on screen.
    recordUnknownError(error, "class-marks/read")
  }
}

function connect(): void {
  if (isConnected) return
  // For the life of the app: some mark is on screen all the time.
  subscribeToTableChanges(TABLES, refresh)
  isConnected = true
  refresh()
}

/**
 * At the start of the app, once the old app is imported and before the first screen. A
 * failure does not stop the app: each refresh does it again, before it writes.
 */
export function startClassMarks(): void {
  // Register revision tracking before saveMarks so any calendar/class write
  // after this point invalidates the locally reused timetable.
  currentTimetableRevision()
  let loaded: StudentTimetable | undefined
  try {
    loaded = db.transaction(saveMarks)
  } catch (error) {
    recordUnknownError(error, "class-marks/save")
  }
  if (loaded !== undefined)
    savedTimetable = { revision: currentTimetableRevision(), timetable: loaded }
  if (isConnected) refresh()
  else connect()
}

/** Right after the timetable was replaced: populates the shared timetable cache too. */
export const showMarksOfNewTimetable = (): void => {
  savedTimetable = undefined
  refresh(refreshTimetable)
}

/**
 * An exam mark is on one date. The event that takes one is read again here, whoever asks:
 * since the screen was drawn it can have a rule, and the mark would be on all its dates.
 */
const refuseSeries = (tx: Transaction, edits: readonly StudentEdit[]): void => {
  for (const { kind, record } of edits)
    if (kind === "personalEvent") refuseManyDates(tx, record)
}

/**
 * Writes the edits that `plan` makes from the marks of now, and shows the result. A `date`
 * of a series gets an event of its own first, and `plan` its id.
 */
export function editMarks(
  plan: (
    rows: MarkRows,
    placed: PlacedMarks,
    held: string | undefined,
  ) => readonly StudentEdit[],
  date?: DateToHold,
): MarkUndo {
  return tellAfter((say) => {
    const undo = db.transaction((tx) => {
      placeLearned(tx)
      const held = date && holdDate(tx, date, say)
      const rows = readMarkRows(tx)
      const timetable = readCurrentTimetable()
      // Most times it is what the screens show already.
      const shown = source?.text === textOf(rows) ? source.placed : null
      const placed =
        shown?.timetable === timetable ? shown : placeMarks(rows, timetable)
      const edits = plan(rows, placed, held)
      if (edits.length === 0) return []
      refuseSeries(tx, edits)
      return writeStudentEdits(edits, { tx }).undo
    })
    refresh()
    return undo
  })
}

/** Takes back one action, and nothing else. */
export function undoMarks(edits: MarkUndo): void {
  if (edits.length === 0) return
  // The writer opens the transaction: it is the one that knows what was played.
  writeStudentEdits(edits, {
    check: (tx) => {
      placeLearned(tx)
      refuseSeries(tx, edits)
    },
  })
  refresh()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  connect()
  return () => void listeners.delete(listener)
}

export const getMarkBook = (): MarkBook => book

/**
 * The marks as the database has them now, for a read without a screen: the book of the
 * screens stays the last good one when a read fails. This one throws then.
 */
export function readMarkBook(
  getTimetable: () => StudentTimetable = loadTimetable,
): MarkBook {
  const rows = readMarkRows(db)
  return buildMarkBook(
    rows,
    needsTimetable(rows) ? placeMarks(rows, getTimetable()) : null,
  )
}

export const useMarkBook = (): MarkBook =>
  useSyncExternalStore(subscribe, getMarkBook)

/** The classes the student hid, in the shape every filter reads. */
export const useHiddenEvents = (): HiddenEventsSet =>
  useSyncExternalStore(subscribe, () => book.hidden)

/** The exam marks of the student, in the shape of the shared rules. */
export const useExamOverrides = (): ExamOverridesSet =>
  useSyncExternalStore(subscribe, () => book.exams)
