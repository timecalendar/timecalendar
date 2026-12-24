import type { ClassToMark } from "@/features/class-marks/data"

/**
 * What a mark set from a screen names: the class as the screen shows it, so that a
 * refresh between a question and its answer cannot put another one behind its id. The
 * id of an event of the student never changes hands.
 */
export const toClassShown = (event: {
  id: string
  /** The title of the school, when the student gave another one. */
  originalTitle?: string | undefined
  title: string | undefined
  startsAt: Date
  location: string | undefined
  userCalendarId: string | undefined
}): ClassToMark =>
  event.userCalendarId
    ? {
        uid: event.id,
        title: event.originalTitle ?? event.title,
        start: event.startsAt.toISOString(),
        location: event.location,
        calendarId: event.userCalendarId,
      }
    : event.id
