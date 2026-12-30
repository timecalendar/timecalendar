import type { ExamOverridesInput } from "@timecalendar/client-core/exams"

import {
  calendarEvents,
  checklistItems,
  classMarks,
  dateMarks,
  personalEvents,
  subjectOverrides,
  trackTableChanges,
  userCalendars,
} from "@/db"
import {
  type CalendarEvent,
  type DateRange,
  type DecodeOptions,
  eventKey,
  isExamCalendarEvent,
  type MarkBook,
  readCalendarEvents,
  readMarkBook,
} from "@/features/calendar/data"
import {
  type ChecklistProgressMap,
  loadChecklistProgress,
  loadTasksOfNow,
  loadTimetable,
  type StudentTimetable,
  type TaskBook,
} from "@/features/event-checklists"

import { readExamEventUids } from "./exam-uids"

// What the student sees outside of the app: the widgets of the phone, and the watch. They
// share this reading, so a class has the same name, color and marks on both.

const SNAPSHOT_TABLES = [
  calendarEvents,
  userCalendars,
  personalEvents,
  dateMarks,
  checklistItems,
  classMarks,
  subjectOverrides,
]

let snapshotRevision: (() => number) | undefined

function currentSnapshotRevision(): number | undefined {
  if (snapshotRevision === undefined) {
    try {
      snapshotRevision = trackTableChanges(SNAPSHOT_TABLES)
    } catch {
      return undefined
    }
  }
  return snapshotRevision()
}

/**
 * Lazily-populated snapshot shared across `readShownEvents` / widget / watch
 * reads in a single background refresh, so the whole-table `loadTimetable()`,
 * mark book and task book are loaded at most once instead of up to 4 times.
 * Automatically invalidates if any underlying timetable table changes.
 */
export interface SharedTimetableSnapshot {
  getTimetable: () => StudentTimetable
  getMarkBook: () => MarkBook
  getTasks: () => TaskBook
  isFresh: () => boolean
}

export function createSharedTimetableSnapshot(): SharedTimetableSnapshot {
  const capturedRevision = currentSnapshotRevision()
  let timetable: StudentTimetable | undefined
  let markBook: MarkBook | undefined
  let tasks: TaskBook | undefined
  const isFresh = () =>
    capturedRevision === undefined ||
    currentSnapshotRevision() === capturedRevision
  const getTimetable = () => {
    if (timetable !== undefined && isFresh()) return timetable
    const fresh = loadTimetable()
    if (isFresh()) timetable = fresh
    return fresh
  }
  return {
    isFresh,
    getTimetable,
    getMarkBook: () => {
      if (markBook !== undefined && isFresh()) return markBook
      const fresh = readMarkBook(getTimetable)
      if (isFresh()) markBook = fresh
      return fresh
    },
    getTasks: () => {
      if (tasks !== undefined && isFresh()) return tasks
      const fresh = loadTasksOfNow(getTimetable)
      if (isFresh()) tasks = fresh
      return fresh
    },
  }
}

/** What the phone knows of the events, beside the events. */
export interface EventMarks {
  checklistProgress: ChecklistProgressMap
  examUids: ReadonlySet<string>
  examOverrides?: ExamOverridesInput | undefined
}

export interface EventDescription {
  /** Unique: two dates of an event that repeats have two. */
  uid: string
  title: string | null
  location: string | null
  /** Validated `#RRGGBB`. */
  color: string
  isExam: boolean
  tasksLeft: number
}

export function describeEvent(
  event: CalendarEvent,
  { checklistProgress, examUids, examOverrides }: EventMarks,
): EventDescription {
  const uid = eventKey(event.identity)
  const progress = checklistProgress.get(uid)
  return {
    uid,
    title: event.title ?? null,
    location: event.location ?? null,
    color: event.color,
    // The event carries its subject override, so the canonical detector badges a
    // course renamed "Partiel Algo" as Search, the Tasks hub and reminders do. A
    // personal event is never badged here.
    isExam:
      event.identity.source === "synced" &&
      isExamCalendarEvent(event, examUids, examOverrides),
    tasksLeft: progress === undefined ? 0 : progress.total - progress.completed,
  }
}

/**
 * The events of a range and their marks, read once and without React, from the database as
 * it is now. Only the marks of the events that `select` keeps are read. It throws when the
 * database cannot be read.
 */
export function readShownEvents(
  range: DateRange,
  {
    select = (events) => events,
    snapshot,
    ...options
  }: DecodeOptions & {
    select?: (events: readonly CalendarEvent[]) => readonly CalendarEvent[]
    snapshot?: SharedTimetableSnapshot | undefined
  } = {},
): EventMarks & { events: readonly CalendarEvent[] } {
  const shared = snapshot?.isFresh()
    ? snapshot
    : createSharedTimetableSnapshot()
  const { hidden, exams } = shared.getMarkBook()
  const events = select(readCalendarEvents(range, hidden, options))
  return {
    events,
    checklistProgress: loadChecklistProgress(
      events.map(({ identity }) => eventKey(identity)),
      { tasks: shared.getTasks() },
    ),
    examUids: readExamEventUids(events.map(({ id }) => id)),
    examOverrides: exams,
  }
}
