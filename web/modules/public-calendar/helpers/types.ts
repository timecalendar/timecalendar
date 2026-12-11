// Domain model of a publicly shared timetable, parsed from the
// `POST /calendars/sync` payload (`CalendarWithContent` in the OpenAPI spec).

export const EVENT_KINDS = [
  "cm",
  "td",
  "tp",
  "tp2",
  "project",
  "exam",
  "class",
] as const

export type EventKind = (typeof EVENT_KINDS)[number]

export type EventTag = {
  name: string
  color: string
}

export type TimetableEvent = {
  uid: string
  title: string
  start: Date
  end: Date
  allDay: boolean
  location: string | null
  description: string | null
  teachers: string[]
  kind: EventKind
  /** Normalized `#rrggbb` subject color. */
  color: string
  tags: EventTag[]
}

export type PublicCalendar = {
  name: string
  schoolName: string | null
  lastUpdatedAt: Date | null
}

export type PublicTimetable = {
  calendar: PublicCalendar
  /** Sorted by start, then end. */
  events: TimetableEvent[]
}
