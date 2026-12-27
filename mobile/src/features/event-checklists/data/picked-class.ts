import type { TimetableClass } from "@timecalendar/client-core/classes"

/** A class of the timetable, with what tells the student which one it is. */
export type PickedClass = TimetableClass & { allDay: boolean }

/** The screens show the texts of the school without the spaces around them. */
const isSameText = (a?: string | null, b?: string | null) =>
  (a ?? "").trim() === (b ?? "").trim()

const isSameClass = (picked: PickedClass, one: PickedClass): boolean =>
  one.calendarId === picked.calendarId &&
  one.allDay === picked.allDay &&
  isSameText(one.title, picked.title) &&
  Date.parse(one.start) === Date.parse(picked.start)

/**
 * Is this class still what the screen shows? An all-day class can start at the same instant
 * as one of the evening before, and two calendars can have the same class.
 */
export const isAsShown = (picked: PickedClass, one: PickedClass): boolean =>
  isSameClass(picked, one) && isSameText(one.location, picked.location)

/**
 * The class of a list that the student picked, as the sheet showed it last: one that is
 * still the same, or that has its id when only the room changed. A saved task has to guess
 * more (`findClass`). Here the student is there to pick again. Only for the classes that
 * the student sees: elsewhere, the one it finds could be hidden.
 */
export function findPickedClass<T extends PickedClass>(
  picked: PickedClass,
  classes: readonly T[],
): T | undefined {
  const hasId = ({ uid }: T) => isSameText(uid, picked.uid)
  const asShown = classes.filter((one) => isAsShown(picked, one))
  return (
    asShown.find(hasId) ??
    asShown[0] ??
    classes.find((one) => hasId(one) && isSameClass(picked, one))
  )
}
