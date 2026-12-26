import {
  copyClass,
  indexTimetable,
  type Timetable,
  type TimetableClass,
} from "@timecalendar/client-core/classes"

import {
  calendarEvents,
  db,
  notInArray,
  type SavedClass,
  type Transaction,
  trackTableChanges,
  userCalendars,
} from "@/db"

import type { PickedClass } from "./picked-class"
import { readReplacedCalendars } from "./replaced-calendars"

export type Reader = Pick<Transaction, "select" | "selectDistinct">

export type StudentClass = TimetableClass & { end: string }

export interface StudentTimetable {
  /** By id: this database keeps one row for each. */
  classes: ReadonlyMap<string, StudentClass & PickedClass>
  index: Timetable<StudentClass>
  /** The list the student manages, whole. */
  calendars: readonly { id: string }[]
}

/** Finds the classes of these calendars, and those of the ones they replaced. */
export function indexStudentClasses(
  events: readonly StudentClass[],
  calendars: readonly { id: string }[],
): Timetable<StudentClass> {
  const index = indexTimetable(events, calendars)
  const replaced = readReplacedCalendars()
  if (replaced.size === 0) return index
  const own = new Set(calendars.map(({ id }) => id))
  return {
    ...index,
    shelfOf: (id) => {
      let current = id
      while (current && !own.has(current)) current = replaced.get(current)
      return index.shelfOf(current)
    },
  }
}

/**
 * Every class of every calendar, those switched off included, with the school's own
 * titles, ready to find a class again. It reads the whole table: only when the
 * timetable changed, never while a screen draws.
 */
export function loadTimetable(reader: Reader = db): StudentTimetable {
  const events: (StudentClass & PickedClass)[] = reader
    .select({
      uid: calendarEvents.uid,
      title: calendarEvents.title,
      start: calendarEvents.startsAt,
      end: calendarEvents.endsAt,
      location: calendarEvents.location,
      calendarId: calendarEvents.userCalendarId,
      allDay: calendarEvents.allDay,
    })
    .from(calendarEvents)
    .all()
  const calendars = reader
    .select({ id: userCalendars.id })
    .from(userCalendars)
    .all()
  return {
    classes: new Map(events.map((event) => [event.uid.trim(), event])),
    index: indexStudentClasses(events, calendars),
    calendars,
  }
}

/** The calendars that show at least one class. */
export const readShownCalendars = (reader: Reader): ReadonlySet<string> =>
  new Set(
    reader
      .selectDistinct({ id: calendarEvents.userCalendarId })
      .from(calendarEvents)
      .all()
      .map(({ id }) => id),
  )

/** Is there a calendar that shows no class: empty, or not loaded yet? */
export const hasEmptyCalendar = (reader: Reader): boolean =>
  reader
    .select({ id: userCalendars.id })
    .from(userCalendars)
    .where(
      notInArray(
        userCalendars.id,
        reader
          .selectDistinct({ id: calendarEvents.userCalendarId })
          .from(calendarEvents),
      ),
    )
    .limit(1)
    .all().length > 0

/** The copy a task keeps of the class that has this id now. Null when none has. */
export function copyPresentClass(
  { classes, index }: StudentTimetable,
  eventUid: string,
): SavedClass | null {
  const present = classes.get(eventUid)
  return present ? copyClass(present, index) : null
}

let revision: (() => number) | undefined
let known: { revision: number; timetable: StudentTimetable } | undefined

/** The same, read again only when the timetable or the list of calendars changed. */
export function readTimetable(): StudentTimetable {
  revision ??= trackTableChanges([calendarEvents, userCalendars])
  const now = revision()
  if (known?.revision !== now)
    known = { revision: now, timetable: loadTimetable() }
  return known.timetable
}
