import {
  type DateMove,
  type Day,
  DEFAULT_EVENT_START_HOUR,
  isMovedBy,
  roundUpToHalfHour,
  type EventFields,
  type SeenDate,
} from "@timecalendar/client-core/events"
import { hasExamKeyword } from "@timecalendar/client-core/exams"
import { isSameDay, setHours } from "date-fns"
import type { PersonalEventRow } from "../store/workspaceRows"
import type { WorkspaceEvent } from "../types"

/** An event of the student, and the day in the name of the date when it repeats. */
export type EventDate = { id: string; day?: Day | undefined }

/**
 * The key of an event of the student in a list. It is without the start, so that the
 * details stay on an event that moves. An id can be any text: the day comes before it,
 * so no id looks like the date of another one. Never read an event back from a key.
 */
export const keyOfDate = ({ id, day }: EventDate) =>
  day === undefined ? `personal:${id}` : `personal ${day}:${id}`

/** What a screen keeps of a date that it shows, to find that one again and no other. */
export const seenDateOf = (
  id: string,
  {
    dateOf,
    repeat,
    start,
  }: Pick<WorkspaceEvent, "dateOf" | "repeat" | "start">,
): SeenDate => ({
  event: id,
  isOnce: !repeat || repeat.isOwn,
  shownAt: new Date(start),
  name: dateOf ?? null,
})

/** Where these edits of this page put a date, one after the other. Null once it is deleted. */
export const movedBy = (
  seen: SeenDate,
  moves: readonly DateMove[],
): SeenDate | null =>
  moves.reduce<SeenDate | null>(
    (on, move) => (on && isMovedBy(on, move) ? move.to : on),
    seen,
  )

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
  key: keyOfDate({ id: row.id }),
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

/**
 * When a new event starts: today at the next half hour, another day at 9:00.
 * `day` is the start of a day, on the browser's clock.
 */
export function newEventStart(day: Date, now: Date): Date {
  if (isSameDay(day, now))
    return roundUpToHalfHour(now, -now.getTimezoneOffset())
  return setHours(day, DEFAULT_EVENT_START_HOUR)
}
