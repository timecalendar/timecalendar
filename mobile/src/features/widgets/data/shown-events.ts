import type { ExamOverridesInput } from "@timecalendar/client-core/exams"

import {
  type CalendarEvent,
  type DateRange,
  type DecodeOptions,
  eventKey,
  isExamCalendarEvent,
  readCalendarEvents,
  readMarkBook,
} from "@/features/calendar/data"
import {
  type ChecklistProgressMap,
  loadChecklistProgress,
} from "@/features/event-checklists"

import { readExamEventUids } from "./exam-uids"

// What the student sees outside of the app: the widgets of the phone, and the watch. They
// share this reading, so a class has the same name, color and marks on both.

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
    ...options
  }: DecodeOptions & {
    select?: (events: readonly CalendarEvent[]) => readonly CalendarEvent[]
  } = {},
): EventMarks & { events: readonly CalendarEvent[] } {
  const { hidden, exams } = readMarkBook()
  const events = select(readCalendarEvents(range, hidden, options))
  return {
    events,
    checklistProgress: loadChecklistProgress(
      events.map(({ identity }) => eventKey(identity)),
    ),
    examUids: readExamEventUids(events.map(({ id }) => id)),
    examOverrides: exams,
  }
}
