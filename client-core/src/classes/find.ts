import type { SavedClass } from "./copy"
import { readClassId, readInstant } from "./identity"
import {
  atPlace,
  type ClassEntry,
  contentOf,
  identityOf,
  type Timetable,
  type TimetableClass,
} from "./timetable"

/**
 * The rule that found a class, the closest first:
 * 1. same id, title and start;
 * 2. same title and start, and the only one in the same place;
 * 3. same title and start, the only one, and it had no twin;
 * 4. same id, with the same title or the same start, moved by 120 days or less.
 */
export type ClassRule = 1 | 2 | 3 | 4

export type ClassMatch<T extends TimetableClass = TimetableClass> = {
  rule: ClassRule
  /** One class: more than one event when several calendars show it. */
  events: readonly [T, ...T[]]
}

const MAX_MOVE_IN_DAYS = 120

/** UTC days, so that a clock change on the way does not count as a day. */
const daysBetween = (a: number, b: number) =>
  Math.abs(Math.floor(a / 86_400) - Math.floor(b / 86_400))

/**
 * The stored key, or one made again from the title. No title gives a key with a
 * line break: one that has it is damaged, and it would mix up the parts of the
 * identities compared below.
 */
const titleKeyOf = ({ titleKey, title }: SavedClass, timetable: Timetable) =>
  titleKey && !String(titleKey).includes("\n")
    ? titleKey
    : timetable.keyOf(title)

type Located<T> = { rule: ClassRule; entry: ClassEntry<T> } | null

const known = new WeakMap<object, WeakMap<SavedClass, Located<unknown>>>()

/**
 * Searched once for each copy: ticking a task changes neither the timetable nor the
 * copies, and none of them is ever changed in place.
 */
export function locate<T extends TimetableClass>(
  saved: SavedClass | null | undefined,
  timetable: Timetable<T>,
): Located<T> {
  // A stored copy can be damaged, and only an object can be remembered.
  if (!saved || typeof saved !== "object") return null
  let ofTimetable = known.get(timetable)
  if (!ofTimetable) {
    ofTimetable = new WeakMap()
    known.set(timetable, ofTimetable)
  }
  let located = ofTimetable.get(saved) as Located<T> | undefined
  if (located === undefined) {
    located = search(saved, timetable)
    ofTimetable.set(saved, located)
  }
  return located
}

function search<T extends TimetableClass>(
  saved: SavedClass,
  timetable: Timetable<T>,
): Located<T> {
  const start = readInstant(saved.start)
  if (start === null) return null
  const uid = readClassId(saved.uid)
  const titleKey = titleKeyOf(saved, timetable)

  const unchanged = timetable.entries.get(identityOf(uid, titleKey, start))
  if (uid && unchanged) return { rule: 1, entry: unchanged }

  // An id, and a course name, mean something in one calendar. The others are
  // searched only once that calendar is gone.
  const shelf = timetable.shelfOf(saved.calendarId)

  if (titleKey) {
    const content = contentOf(titleKey, start)
    const place = timetable.keyOf(saved.location)
    const inPlace = shelf.byPlace.get(atPlace(content, place))
    if (inPlace) return { rule: 2, entry: inPlace }
    const same = shelf.byContent.get(content)
    if (same !== undefined && saved.hadTwin === false)
      return same && { rule: 3, entry: same }
  }

  if (!uid) return null
  const sameId = shelf.byId.get(uid)
  if (sameId === undefined) return null

  if (!(sameId instanceof Set)) {
    return ((titleKey && sameId.titleKey === titleKey) ||
      sameId.start === start) &&
      daysBetween(sameId.start, start) <= MAX_MOVE_IN_DAYS
      ? { rule: 4, entry: sameId }
      : null
  }

  if (sameId.size < 8) {
    let matched: ClassEntry<T> | null = null
    for (const entry of sameId) {
      if (
        ((titleKey && entry.titleKey === titleKey) || entry.start === start) &&
        daysBetween(entry.start, start) <= MAX_MOVE_IN_DAYS
      ) {
        if (matched !== null) return null
        matched = entry
      }
    }
    return matched ? { rule: 4, entry: matched } : null
  }

  const index = shelf.sameIdIndexOf(uid)
  if (!index) return null
  const byStart = index.byStart.get(start)
  if (byStart === null) return null
  let matched: ClassEntry<T> | null = byStart ?? null

  if (titleKey) {
    const byTitle = index.byTitle.get(titleKey)
    if (byTitle !== undefined) {
      if (byTitle instanceof Set) {
        for (const entry of byTitle) {
          if (
            entry !== matched &&
            daysBetween(entry.start, start) <= MAX_MOVE_IN_DAYS
          ) {
            if (matched !== null) return null
            matched = entry
          }
        }
      } else if (
        byTitle !== matched &&
        daysBetween(byTitle.start, start) <= MAX_MOVE_IN_DAYS
      ) {
        if (matched !== null) return null
        matched = byTitle
      }
    }
  }
  return matched ? { rule: 4, entry: matched } : null
}

/**
 * The class of today's timetable that a saved copy names, or null when it cannot
 * be found: a wrong class is worse than none.
 */
export function findClass<T extends TimetableClass>(
  saved: SavedClass | null | undefined,
  timetable: Timetable<T>,
): ClassMatch<T> | null {
  const found = locate(saved, timetable)
  return found && { rule: found.rule, events: found.entry.events }
}
