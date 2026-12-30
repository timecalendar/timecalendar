import { copyClass, type SavedClass, type ShownClass } from "../classes"
import { locate } from "../classes/find"
import { readClassId, readInstant } from "../classes/identity"
import {
  type ClassEntry,
  contentOf,
  identityOf,
  type Timetable,
  type TimetableClass,
} from "../classes/timetable"
import type { SubjectKey } from "../subjects"
import type { TaskOwner } from "../sync/contract"
import { compareTasks, type PlacedTask } from "./order"

export type OwnedTask = PlacedTask & { owner: TaskOwner }

/** The copy of a class that an older phone saved may lack fields. */
type SavedOwner =
  | Exclude<TaskOwner, { class: unknown }>
  | { readonly class: SavedClass }

type SavedTask = PlacedTask & { owner: SavedOwner }

export type MatchedTasks<
  T extends SavedTask = OwnedTask,
  E extends TimetableClass = TimetableClass,
> = {
  /** Each class that has tasks: several events when several calendars show it. */
  classes: readonly {
    events: readonly [E, ...E[]]
    tasks: readonly T[]
  }[]
  /** By the id of the event. */
  personalEvents: ReadonlyMap<string, readonly T[]>
  /**
   * Their class is not in the timetable, or cannot be told from another one; or
   * their event is gone. With those above, every task is there exactly once.
   */
  withoutOwner: readonly T[]
  /**
   * The tasks of a class as a screen shows it, which can be older than the
   * timetable: one that moved since, or that disappeared, keeps its tasks there.
   */
  tasksOfClass: (event: ShownClass) => readonly T[]
}

const MAX_MOVE_IN_DAYS = 120

const daysBetween = (a: number, b: number) =>
  Math.abs(Math.floor(a / 86_400) - Math.floor(b / 86_400))

const copyOf = (owner: SavedOwner) => ("class" in owner ? owner.class : null)

const titleKeyOf = (
  { titleKey, title }: SavedClass,
  timetable: Timetable,
): SubjectKey =>
  titleKey && !String(titleKey).includes("\n")
    ? titleKey
    : timetable.keyOf(title)

function addTo<K, T>(lists: Map<K, T[]>, key: K, task: T) {
  const list = lists.get(key)
  if (list) list.push(task)
  else lists.set(key, [task])
}

type UnmatchedEntry<T> = {
  readonly index: number
  readonly task: T
  readonly saved: SavedClass
  readonly uid: string
  readonly titleKey: SubjectKey
  readonly start: number
}

type UnmatchedIndex<T> = {
  readonly byUid: ReadonlyMap<string, readonly UnmatchedEntry<T>[]>
  readonly byContent: ReadonlyMap<string, readonly UnmatchedEntry<T>[]>
}

function buildUnmatchedIndex<T extends SavedTask>(
  withoutOwner: readonly T[],
  timetable: Timetable,
): UnmatchedIndex<T> {
  const byUid = new Map<string, UnmatchedEntry<T>[]>()
  const byContent = new Map<string, UnmatchedEntry<T>[]>()
  for (let index = 0; index < withoutOwner.length; index += 1) {
    const task = withoutOwner[index]
    if (!task) continue
    const saved = copyOf(task.owner)
    if (!saved || typeof saved !== "object") continue
    const start = readInstant(saved.start)
    if (start === null) continue
    const uid = readClassId(saved.uid)
    const titleKey = titleKeyOf(saved, timetable)
    if (!uid && !titleKey) continue
    const entry: UnmatchedEntry<T> = {
      index,
      task,
      saved,
      uid,
      titleKey,
      start,
    }
    if (uid) addTo(byUid, uid, entry)
    if (titleKey) addTo(byContent, contentOf(titleKey, start), entry)
  }
  return { byUid, byContent }
}

/**
 * Matches a single event outside `timetable` with the exact same 4 rules as
 * `locate(saved, indexTimetable([event], []))`.
 */
function matchesSingleEvent<T>(
  cand: UnmatchedEntry<T>,
  evUid: string,
  evTitleKey: SubjectKey,
  evStart: number,
  getEvPlace: () => SubjectKey,
  timetable: Timetable,
): boolean {
  if (
    cand.uid !== "" &&
    cand.uid === evUid &&
    cand.titleKey === evTitleKey &&
    cand.start === evStart
  )
    return true
  if (
    cand.titleKey !== "" &&
    cand.titleKey === evTitleKey &&
    cand.start === evStart
  ) {
    if (timetable.keyOf(cand.saved.location) === getEvPlace()) return true
    if (cand.saved.hadTwin === false) return true
  }
  return (
    cand.uid === evUid &&
    ((cand.titleKey !== "" && cand.titleKey === evTitleKey) ||
      cand.start === evStart) &&
    daysBetween(evStart, cand.start) <= MAX_MOVE_IN_DAYS
  )
}

/**
 * Gives every task to its class or its event, in order. A class is found as a
 * hidden class or an exam mark is: `timetable` holds every saved calendar, those
 * switched off included.
 */
export function matchTasks<T extends SavedTask, E extends TimetableClass>(
  tasks: readonly T[],
  timetable: Timetable<E>,
  personalEvents: readonly { id: string }[],
): MatchedTasks<T, E> {
  const eventIds = new Set(personalEvents.map(({ id }) => id))
  const ofClasses = new Map<ClassEntry<E>, T[]>()
  const ofEvents = new Map<string, T[]>()
  const withoutOwner: T[] = []
  for (const task of [...tasks].sort(compareTasks)) {
    const { owner } = task
    const entry = locate(copyOf(owner), timetable)?.entry
    if (entry) addTo(ofClasses, entry, task)
    else if ("personalEvent" in owner && eventIds.has(owner.personalEvent))
      addTo(ofEvents, owner.personalEvent, task)
    else withoutOwner.push(task)
  }

  let unmatchedIndex: UnmatchedIndex<T> | null = null

  return {
    classes: [...ofClasses].map(([{ events }, own]) => ({
      events,
      tasks: own,
    })),
    personalEvents: ofEvents,
    withoutOwner,
    tasksOfClass(event) {
      const start = readInstant(event.start)
      if (start === null) return []
      const uid = readClassId(event.uid)
      if (!uid) return []
      const titleKey = timetable.keyOf(event.title)
      const identity = identityOf(uid, titleKey, start)
      const entry =
        timetable.entries.get(identity) ??
        locate(copyClass(event, timetable), timetable)?.entry
      if (entry) return ofClasses.get(entry) ?? []
      if (withoutOwner.length === 0) return []

      unmatchedIndex ??= buildUnmatchedIndex(withoutOwner, timetable)
      const byUid = unmatchedIndex.byUid.get(uid)
      const byContent = titleKey
        ? unmatchedIndex.byContent.get(contentOf(titleKey, start))
        : undefined
      if (!byUid && !byContent) return []

      let evPlace: SubjectKey | undefined
      const getEvPlace = () => {
        evPlace ??= timetable.keyOf(event.location)
        return evPlace
      }

      const found: T[] = []
      if (!byContent) {
        for (const cand of byUid ?? []) {
          if (
            matchesSingleEvent(
              cand,
              uid,
              titleKey,
              start,
              getEvPlace,
              timetable,
            )
          )
            found.push(cand.task)
        }
        return found
      }
      if (!byUid) {
        for (const cand of byContent) {
          if (
            matchesSingleEvent(
              cand,
              uid,
              titleKey,
              start,
              getEvPlace,
              timetable,
            )
          )
            found.push(cand.task)
        }
        return found
      }

      // Both buckets are sorted by ascending `index`; merge without duplicates.
      let i = 0
      let j = 0
      while (i < byUid.length || j < byContent.length) {
        const left = byUid[i]
        const right = byContent[j]
        let cand: UnmatchedEntry<T>
        if (left && (!right || left.index < right.index)) {
          cand = left
          i += 1
        } else if (right && (!left || right.index < left.index)) {
          cand = right
          j += 1
        } else {
          cand = left!
          i += 1
          j += 1
        }
        if (
          matchesSingleEvent(cand, uid, titleKey, start, getEvPlace, timetable)
        )
          found.push(cand.task)
      }
      return found
    },
  }
}
