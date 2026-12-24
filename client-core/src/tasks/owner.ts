import { copyClass, type SavedClass, type ShownClass } from "../classes"
import { locate } from "../classes/find"
import { readClassId, readInstant } from "../classes/identity"
import {
  type ClassEntry,
  identityOf,
  indexTimetable,
  type Timetable,
  type TimetableClass,
} from "../classes/timetable"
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

const copyOf = (owner: SavedOwner) => ("class" in owner ? owner.class : null)

function addTo<K, T>(lists: Map<K, T[]>, key: K, task: T) {
  const list = lists.get(key)
  if (list) list.push(task)
  else lists.set(key, [task])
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
      const identity = identityOf(uid, timetable.keyOf(event.title), start)
      const entry =
        timetable.entries.get(identity) ??
        locate(copyClass(event, timetable), timetable)?.entry
      if (entry) return ofClasses.get(entry) ?? []
      const alone = indexTimetable([event], [])
      return withoutOwner.filter(({ owner }) => locate(copyOf(owner), alone))
    },
  }
}
