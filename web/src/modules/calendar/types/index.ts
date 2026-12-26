import type { DateOf, Day, Repeat } from "@timecalendar/client-core/events"
import type { ExamResolution } from "@timecalendar/client-core/exams"
import type { ImportFailure } from "@timecalendar/client-core/import-recovery"
import type { TaskCount } from "@timecalendar/client-core/tasks"

// The calendar workspace's own data shapes. API payloads are parsed into these
// by the `data/mappers` before they reach the store or any style.

/** The views of the workspace toolbar. */
export type CalendarViewMode = "workWeek" | "week" | "day" | "agenda"

/** The views the timed grid renders. */
export type TimedViewMode = Exclude<CalendarViewMode, "agenda">

export const CALENDAR_VIEW_MODES: readonly CalendarViewMode[] = [
  "workWeek",
  "week",
  "day",
  "agenda",
]

export const EVENT_TYPES = [
  "cm",
  "td",
  "tp",
  "tp2",
  "project",
  "exam",
  "class",
] as const

/** What the server sends, and the student's own events. */
export type CalendarEventType = (typeof EVENT_TYPES)[number] | "personal"

export type CalendarEventTag = {
  name: string
  /** An opaque `#RRGGBB` hex. */
  color: string
}

/** One course as the workspace keeps it: ISO dates, sanitized colours. */
export type CalendarEventData = {
  uid: string
  title: string
  /** ISO 8601 instant. */
  start: string
  /** ISO 8601 instant, after `start`. */
  end: string
  allDay: boolean
  type: CalendarEventType
  /** An opaque `#RRGGBB` hex. */
  color: string
  location: string | null
  description: string | null
  teachers: string[]
  tags: CalendarEventTag[]
  canceled: boolean
}

/** The calendar metadata a sync returns. */
export type SyncedCalendarInfo = {
  id: string
  token: string
  name: string
  schoolId: string | null
  schoolName: string | null
  lastUpdatedAt: string | null
}

export type SyncedCalendar = {
  calendar: SyncedCalendarInfo
  events: CalendarEventData[]
}

/** What the server said of the saved calendars. */
export type CalendarRefresh = {
  calendars: SyncedCalendar[]
  /** The tokens of those it no longer has. */
  missing: string[]
}

/** What a pasted link gave: a calendar, or why there is none. */
export type CalendarImport =
  | { created: CreatedCalendar; failure: null }
  | { created: null; failure: ImportFailure }

/** A calendar just created by the server, with its first sync. */
export type CreatedCalendar = {
  token: string
  synced: SyncedCalendar[]
}

/** A calendar the student added to the workspace. */
export type SavedCalendar = {
  /** Local id, stable across renames. */
  id: string
  token: string
  name: string
  schoolId?: string
  schoolName?: string
  /** An opaque `#RRGGBB` hex: checkbox, badges and the fallback event colour. */
  color: string
  visible: boolean
  /** ISO 8601 instant of the last successful sync. */
  lastSyncedAt?: string
  /** When the server last said that it no longer has this calendar. */
  missingAt?: string
}

export type EventRepeat = {
  /** The one of its series. Null when this version does not know it: it shows once. */
  rule: Repeat | null
  /** This date is an event of its own: the student changed it, or gave it a task. */
  isOwn: boolean
  /** Its title, its day, its hours, its place or its notes are not those of the series. */
  isChanged: boolean
}

/** An event merged from a visible calendar, carrying that calendar's identity. */
export type WorkspaceEvent = CalendarEventData & {
  /**
   * `${calendarId}:${uid}:${start}:${title key}`: unique across merged calendars.
   */
  key: string
  calendarId: string
  calendarName: string
  calendarColor: string
  /** The row of an event of the student's own; absent on a class. */
  personalId?: string
  /** The day in the name of this date, when the event repeats. */
  day?: Day
  /**
   * The name of a date of a series, or of an event that replaced one. It stays when the
   * date gets another id or another day.
   */
  dateOf?: DateOf
  /** Set when the event repeats, and on a changed date of one that repeats. */
  repeat?: EventRepeat
  /** Original feed title when customized by a local subject rule. */
  originalTitle?: string
  /** Local persistent note attached to the course's subject. */
  subjectNote?: string
  /** True when a local subject rule restyles this event. */
  isCustomized?: boolean
  /** Tri-state local exam resolution (occurrence > subject > auto). */
  examResolution?: ExamResolution
  /** The timetable leaves it out: it is hidden, or its calendar is. */
  isHidden?: boolean
  /** On open details: another class had its title and its time at that moment. */
  hadTwin?: boolean
  /** Its tasks; absent without any. */
  taskCount?: TaskCount
}

export type * from "./workspace"
export type * from "./school"
export type * from "./forms"
export type * from "./addCalendar"
