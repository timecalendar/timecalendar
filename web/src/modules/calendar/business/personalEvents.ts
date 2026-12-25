import {
  DEFAULT_EVENT_START_HOUR,
  roundUpToHalfHour,
  type EventFields,
} from "@timecalendar/client-core/events"
import { hasExamKeyword } from "@timecalendar/client-core/exams"
import { isSameDay, setHours } from "date-fns"
import type { PersonalEventRow } from "../store/workspaceRows"
import type { WorkspaceEvent } from "../types"

/** An event of the student's own, as the form reads it. */
export const eventFieldsOfRow = (row: PersonalEventRow): EventFields => ({
  title: row.title,
  color: row.color,
  time: {
    startsAt: new Date(row.time.start),
    endsAt: new Date(row.time.end),
  },
  location: row.location ?? null,
  description: row.description ?? null,
})

const isExam = ({ exam, title }: PersonalEventRow) =>
  exam === "forced" || (exam !== "dismissed" && hasExamKeyword(title))

/**
 * An event of the student's own, as the timetable shows it. Like on the phone,
 * it takes nothing from the subject of the same name, and its own mark makes it
 * an exam or not, before an exam word in its title.
 */
export const toPersonalWorkspaceEvent = (
  row: PersonalEventRow,
  groupName: string,
): WorkspaceEvent => ({
  // Without the start: the details stay on an event that moves.
  key: `personal:${row.id}`,
  personalId: row.id,
  uid: row.id,
  title: row.title,
  start: new Date(row.time.start).toISOString(),
  end: new Date(row.time.end).toISOString(),
  allDay: false,
  type: isExam(row) ? "exam" : "personal",
  color: row.color,
  location: row.location ?? null,
  description: row.description ?? null,
  teachers: [],
  tags: [],
  canceled: false,
  calendarId: "personal",
  calendarName: groupName,
  calendarColor: row.color,
})

/** The classes and the student's own events, by start. */
export const withPersonalEvents = (
  classes: readonly WorkspaceEvent[],
  rows: readonly PersonalEventRow[],
  groupName: string,
): WorkspaceEvent[] =>
  [
    ...classes,
    ...rows.map((row) => toPersonalWorkspaceEvent(row, groupName)),
  ].sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end))

/**
 * When a new event starts: today at the next half hour, another day at 9:00.
 * `day` is the start of a day, on the browser's clock.
 */
export function newEventStart(day: Date, now: Date): Date {
  if (isSameDay(day, now))
    return roundUpToHalfHour(now, -now.getTimezoneOffset())
  return setHours(day, DEFAULT_EVENT_START_HOUR)
}
