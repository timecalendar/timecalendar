import type { SubjectKey } from "../subjects"
import {
  type ClassIdentity,
  readClassId,
  readInstant,
  readTextKey,
} from "./identity"

/** A class of today's timetable, as the school gives it. */
export type TimetableClass = ClassIdentity & {
  location?: string | null | undefined
  /** The calendar that shows it. */
  calendarId?: string | null | undefined
}

/**
 * One class, whatever the number of calendars that show it: the events with the
 * same id, title and start.
 */
export type ClassEntry<T> = {
  uid: string
  titleKey: SubjectKey
  start: number
  events: [T, ...T[]]
}

/** The only class under a key, or null when there are several: no guess. */
type Only<T> = Map<string, ClassEntry<T> | null>

/** One class, or a deduplicated set when several share the key. */
type Bucket<T> = ClassEntry<T> | Set<ClassEntry<T>>

/** Secondary Rule 4 lookup for a uid shared by many classes. */
export type SameIdIndex<T> = {
  byTitle: Map<SubjectKey, Bucket<T>>
  byStart: Map<number, ClassEntry<T> | null>
}

/** The classes of one calendar, or of all of them. */
type Shelf<T> = {
  byContent: Only<T>
  byPlace: Only<T>
  byId: Map<string, Bucket<T>>
  sameIdIndexOf: (uid: string) => SameIdIndex<T> | undefined
}

/** Today's timetable, read once by `indexTimetable`. Its fields are internal. */
export type Timetable<T extends TimetableClass = TimetableClass> = {
  readonly entries: ReadonlyMap<string, ClassEntry<T>>
  /**
   * The classes of a calendar of the student, none when it is empty, and those of
   * every calendar when it is unknown or removed.
   */
  readonly shelfOf: (calendarId?: string | null) => Shelf<T>
  /** The key of a title or of a place, "" for none. */
  readonly keyOf: (text: unknown) => SubjectKey
}

export const contentOf = (titleKey: SubjectKey, start: number) =>
  `${titleKey}\n${start}`

export const identityOf = (uid: string, titleKey: SubjectKey, start: number) =>
  `${uid}\n${contentOf(titleKey, start)}`

export const atPlace = (content: string, place: string) =>
  `${content}\n${place}`

/** An event as it was read; `entry` is null when it has no usable id. */
type Row<T> = {
  entry: ClassEntry<T> | null
  content: string
  place: SubjectKey
}

function addOnly<T>(only: Only<T>, key: string, entry: ClassEntry<T> | null) {
  const present = only.get(key)
  if (present === undefined) only.set(key, entry)
  else if (present !== entry) only.set(key, null)
}

function addBucket<K, T>(
  buckets: Map<K, Bucket<T>>,
  key: K,
  entry: ClassEntry<T>,
) {
  const present = buckets.get(key)
  if (present === undefined) buckets.set(key, entry)
  else if (present instanceof Set) present.add(entry)
  else if (present !== entry) buckets.set(key, new Set([present, entry]))
}

function buildSameIdIndex<T>(entries: Set<ClassEntry<T>>): SameIdIndex<T> {
  const byTitle = new Map<SubjectKey, Bucket<T>>()
  const byStart = new Map<number, ClassEntry<T> | null>()
  for (const entry of entries) {
    if (entry.titleKey) addBucket(byTitle, entry.titleKey, entry)
    const present = byStart.get(entry.start)
    if (present === undefined) byStart.set(entry.start, entry)
    else if (present !== entry) byStart.set(entry.start, null)
  }
  return { byTitle, byStart }
}

function makeShelf<T>(rows: readonly Row<T>[]): Shelf<T> {
  const byContent: Only<T> = new Map()
  const byPlace: Only<T> = new Map()
  const byId = new Map<string, Bucket<T>>()
  const sameIdIndexes = new Map<string, SameIdIndex<T>>()
  for (const { entry, content, place } of rows) {
    // An event without id cannot be followed, but it makes a guess unsafe.
    addOnly(byContent, content, entry)
    addOnly(byPlace, atPlace(content, place), entry)
    if (!entry) continue
    addBucket(byId, entry.uid, entry)
  }
  const sameIdIndexOf = (uid: string): SameIdIndex<T> | undefined => {
    let index = sameIdIndexes.get(uid)
    if (!index) {
      const entries = byId.get(uid)
      if (!(entries instanceof Set)) return undefined
      index = buildSameIdIndex(entries)
      sameIdIndexes.set(uid, index)
    }
    return index
  }
  return { byContent, byPlace, byId, sameIdIndexOf }
}

/** Titles and places repeat all year long: each one is folded once. */
function keyReader(): Timetable["keyOf"] {
  const known = new Map<unknown, SubjectKey>()
  return (text) => {
    let key = known.get(text)
    if (key === undefined) {
      key = readTextKey(text)
      known.set(text, key)
    }
    return key
  }
}

/**
 * Reads the timetable once, so that finding a class does not read it again.
 *
 * `events` holds every class of every calendar, those of a calendar the student
 * switched off included: a class that is only out of sight is not lost.
 *
 * `savedCalendars` is the student's own list of calendars, whole, and never a
 * list made from `events` or from the answers of the server. A calendar missing
 * from both counts as removed, and an edit on one of its classes may then go to
 * a class of another calendar. One that is empty, switched off, still loading or
 * that failed to refresh has to be in the list.
 */
export function indexTimetable<T extends TimetableClass>(
  events: readonly T[],
  savedCalendars: readonly { readonly id: string }[],
): Timetable<T> {
  const entries = new Map<string, ClassEntry<T>>()
  const rows: Row<T>[] = []
  const calendars = new Map<string, Row<T>[]>(
    savedCalendars.map(({ id }) => [id, []]),
  )
  const keyOf = keyReader()

  for (const event of events) {
    const start = readInstant(event.start)
    if (start === null) continue
    const uid = readClassId(event.uid)
    const titleKey = keyOf(event.title)
    let entry: ClassEntry<T> | null = null
    if (uid) {
      const identity = identityOf(uid, titleKey, start)
      entry = entries.get(identity) ?? null
      if (entry) {
        entry.events.push(event)
      } else {
        entry = { uid, titleKey, start, events: [event] }
        entries.set(identity, entry)
      }
    }
    const row: Row<T> = {
      entry,
      content: contentOf(titleKey, start),
      place: keyOf(event.location),
    }
    rows.push(row)
    if (!event.calendarId) continue
    const calendar = calendars.get(event.calendarId)
    if (calendar) calendar.push(row)
    else calendars.set(event.calendarId, [row])
  }

  // Most classes are found unchanged, among `entries`: a shelf is only made for
  // the first one that is not.
  const shelves = new Map<Row<T>[], Shelf<T>>()
  const shelfOf = (calendarId?: string | null) => {
    const searched = calendars.get(calendarId ?? "") ?? rows
    let shelf = shelves.get(searched)
    if (!shelf) {
      shelf = makeShelf(searched)
      shelves.set(searched, shelf)
    }
    return shelf
  }
  return { entries, shelfOf, keyOf }
}
