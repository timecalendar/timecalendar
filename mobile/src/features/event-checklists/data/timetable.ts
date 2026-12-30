import {
  copyClass,
  indexTimetable,
  type Timetable,
  type TimetableClass,
} from "@timecalendar/client-core/classes"

import {
  calendarEvents,
  classSourceColumns,
  desc,
  preferredClass,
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

export type StudentClass = TimetableClass & {
  calendarId: string
  end: string
  displayUid?: string | null
}

/** Only for local display. Copies and matching always use the school uid. */
export const displayIdOf = (event: StudentClass): string =>
  event.displayUid ?? event.uid

export interface StudentTimetable {
  /** One representative per meeting, by its local id. */
  classes: ReadonlyMap<string, StudentClass & PickedClass>
  /** All sources, including the ones switched off. */
  sources: readonly StudentClass[]
  index: Timetable<StudentClass>
  /** The list the student manages, whole. */
  calendars: readonly {
    id: string
    token: string
    unavailableSince: string | null
  }[]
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
    .select(classSourceColumns)
    .from(calendarEvents)
    .orderBy(desc(preferredClass))
    .all()
  const calendars = reader
    .select({
      id: userCalendars.id,
      token: userCalendars.token,
      unavailableSince: userCalendars.unavailableSince,
    })
    .from(userCalendars)
    .all()
  const classes = new Map<string, StudentClass & PickedClass>()
  for (const event of events) {
    const id = displayIdOf(event)
    if (!classes.has(id)) classes.set(id, event)
  }
  return {
    classes,
    sources: events,
    index: indexStudentClasses(events, calendars),
    calendars,
  }
}

/** A first partial answer is insufficient evidence for a permanent uid-only copy. */
export function hasUnansweredCalendar(
  timetable: StudentTimetable,
  received: ReadonlySet<string> = new Set(),
): boolean {
  const cached = new Set(timetable.sources.map(({ calendarId }) => calendarId))
  return timetable.calendars.some(
    ({ id, token, unavailableSince }) =>
      token !== "" && !unavailableSince && !received.has(id) && !cached.has(id),
  )
}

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

function currentRevision(): number {
  revision ??= trackTableChanges([calendarEvents, userCalendars])
  return revision()
}

/** The same, read again only when the timetable or the list of calendars changed. */
export function readTimetable(): StudentTimetable {
  const now = currentRevision()
  if (known?.revision !== now)
    known = { revision: now, timetable: loadTimetable() }
  return known.timetable
}

/**
 * Loads the current timetable and caches it under the current table revision
 * so the trailing table-change notification reuses it instead of scanning and
 * indexing the whole timetable a second time.
 */
export function refreshTimetable(): StudentTimetable {
  const now = currentRevision()
  const timetable = loadTimetable()
  known = { revision: now, timetable }
  return timetable
}

export function sourcesByUid(timetable?: StudentTimetable) {
  const sources = new Map<string, Set<string>>()
  for (const { uid, calendarId } of timetable?.sources ?? []) {
    let calendars = sources.get(uid)
    if (!calendars) sources.set(uid, (calendars = new Set()))
    calendars.add(calendarId)
  }
  return sources
}

// A merge of two subscriptions can leave just one of several meetings
// using the same id. The survivor cannot claim an edit made by id alone.
export function loneAliases(timetable: StudentTimetable): Set<string> {
  const aliases = new Map<string, number>()
  for (const { uid, displayUid } of timetable.classes.values()) {
    if (displayUid) aliases.set(uid, (aliases.get(uid) ?? 0) + 1)
  }
  return new Set([...aliases].flatMap(([uid, n]) => (n === 1 ? [uid] : [])))
}
