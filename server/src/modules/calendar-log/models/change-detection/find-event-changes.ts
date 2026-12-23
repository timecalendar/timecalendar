import { CalendarChange } from "modules/calendar-log/models/calendar-change"
import {
  eventComparisonKey,
  eventContentEquals,
} from "./event-comparison-utils"

/**
 * Minimal interface for calendar event change detection
 * Contains only the fields needed for comparing and tracking changes
 */
export interface EventForChangeDetection {
  uid: string
  title: string
  location: string | null
  startsAt: Date
  endsAt: Date
}

const contentKey = (event: EventForChangeDetection) =>
  eventComparisonKey(event, true)

const uidKey = (event: EventForChangeDetection) => event.uid

/** Pairs each old event with at most one matching new event of the same key. */
const pairBy = <T extends EventForChangeDetection>(
  oldEvents: T[],
  newEvents: T[],
  keyOf: (event: EventForChangeDetection) => string,
  matches: typeof eventContentEquals = () => true,
) => {
  const newByKey = new Map<string, T[]>()
  for (const event of newEvents) {
    const key = keyOf(event)
    const sameKey = newByKey.get(key)
    if (sameKey) sameKey.push(event)
    else newByKey.set(key, [event])
  }

  const pairs: [T, T][] = []
  const oldRest: T[] = []
  for (const event of oldEvents) {
    const sameKey = newByKey.get(keyOf(event)) ?? []
    const index = sameKey.findIndex((other) => matches(event, other))
    if (index === -1) oldRest.push(event)
    else pairs.push([event, sameKey.splice(index, 1)[0]])
  }

  return { pairs, oldRest, newRest: [...newByKey.values()].flat() }
}

/**
 * Returns the list of differences between two arrays of events.
 *
 * A uid names a position in the school's file, not a class: it can change while
 * the class does not, or move to another class. So events with the same content
 * (title, location, start, end) are matched first, and the uid only tells what
 * became of the others.
 */
export const findEventChanges = <T extends EventForChangeDetection>(
  referenceDate: Date,
  oldArray: T[],
  newArray: T[],
): CalendarChange<T> => {
  // Among twins, the one that kept its uid is matched first. Otherwise the twin
  // that moved would be reported as removed and added.
  const same = pairBy(oldArray, newArray, uidKey, eventContentEquals)
  if (same.oldRest.length === 0 && same.newRest.length === 0) {
    return { oldItems: [], newItems: [], changedItems: [] }
  }
  const renumbered = pairBy(same.oldRest, same.newRest, contentKey)
  const changed = pairBy(renumbered.oldRest, renumbered.newRest, uidKey)

  // One twin more or less changes nothing for the student: the class is still
  // there, at the same time.
  const refMs = referenceDate.getTime()
  const oldContents = new Set(oldArray.map(contentKey))
  const newContents = new Set(newArray.map(contentKey))
  const isGone = (event: EventForChangeDetection) =>
    event.startsAt.getTime() >= refMs && !newContents.has(contentKey(event))
  const isNew = (event: EventForChangeDetection) =>
    event.startsAt.getTime() >= refMs && !oldContents.has(contentKey(event))

  return {
    oldItems: changed.oldRest.filter(isGone),
    newItems: changed.newRest.filter(isNew),
    changedItems: changed.pairs.filter(
      ([before, after]) => isGone(before) || isNew(after),
    ),
  }
}
