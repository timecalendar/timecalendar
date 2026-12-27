import type { TimetableClass } from "@timecalendar/client-core/classes"

import type { ClassToMark, ExamTarget } from "@/features/class-marks/data"
import type { PickedClass, TaskTarget } from "@/features/event-checklists/data"
import {
  type DateToHold,
  toDateOnScreen,
} from "@/features/personal-events/data"

import type { EventDetails } from "./event-details"
import type { CalendarEvent } from "./types"

/** An event of a screen, with the title of the school when the student gave another one. */
type ShownEvent = (EventDetails & { originalTitle?: undefined }) | CalendarEvent

const isOfStudent = (event: ShownEvent): boolean =>
  ("identity" in event ? event.identity.source : event.kind) === "personal"

/** A class as the screen shows it, with the title of the school. */
const toSchoolClass = (event: ShownEvent): TimetableClass => ({
  uid: event.id,
  title: event.originalTitle ?? event.title ?? "",
  start: event.startsAt.toISOString(),
  location: event.location,
  calendarId: event.userCalendarId,
})

export const toPickedClass = (event: ShownEvent): PickedClass => ({
  ...toSchoolClass(event),
  allDay: event.allDay,
})

/**
 * What a mark set from a screen names: the class as the screen shows it, so that a
 * refresh between a question and its answer cannot put another one behind its id.
 */
export const toClassShown = (event: ShownEvent): ClassToMark =>
  event.userCalendarId ? toSchoolClass(event) : event.id

/** The date that takes a task or an exam mark. Nothing for a class. */
export function toDateShown(
  event: ShownEvent,
  zone: string,
): DateToHold | undefined {
  if (!isOfStudent(event)) return undefined
  const { id: uid, series, startsAt } = event
  const day = "identity" in event ? event.identity.day : event.day
  return { ...toDateOnScreen({ uid, day, series, startsAt }), zone }
}

export const toExamTarget = (event: ShownEvent, zone: string): ExamTarget =>
  toDateShown(event, zone) ?? toClassShown(event)

export const toTaskTarget = (event: ShownEvent, zone: string): TaskTarget =>
  toDateShown(event, zone) ?? toPickedClass(event)
