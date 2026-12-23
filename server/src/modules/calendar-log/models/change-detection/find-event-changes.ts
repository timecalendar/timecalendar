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

const groupBy = <V>(values: V[], keyOf: (value: V) => string) => {
  const groups = new Map<string, V[]>()
  for (const value of values) {
    const key = keyOf(value)
    const group = groups.get(key)
    if (group) group.push(value)
    else groups.set(key, [value])
  }
  return groups
}

/** Removes from both files the classes that kept their uid and their content. */
const withoutUntouched = <T extends EventForChangeDetection>(
  oldEvents: T[],
  newEvents: T[],
) => {
  const newByUid = groupBy(newEvents, ({ uid }) => uid)
  const oldRest = oldEvents.filter((event) => {
    const sameUid = newByUid.get(event.uid) ?? []
    const index = sameUid.findIndex((other) => eventContentEquals(event, other))
    if (index === -1) return true
    sameUid.splice(index, 1)
    return false
  })
  const newRest = new Set([...newByUid.values()].flat())
  return { oldRest, newRest: newEvents.filter((event) => newRest.has(event)) }
}

type Candidate<T> = { event: T; content: string }

const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)

/**
 * The classes that one file has more times than the other. When it has three
 * identical classes and the other has two, one of the three is in surplus: all
 * three are candidates, and one can be taken.
 */
class Surplus<T extends EventForChangeDetection> {
  /** Sorted, so that the order of the file never decides between twins. */
  readonly candidates: Candidate<T>[] = []
  private readonly left = new Map<string, number>()

  constructor(events: T[], otherEvents: T[]) {
    const others = groupBy<T>(otherEvents, contentKey)
    for (const [content, twins] of groupBy<T>(events, contentKey)) {
      const surplus = twins.length - (others.get(content)?.length ?? 0)
      if (surplus <= 0) continue
      this.left.set(content, surplus)
      for (const event of twins) this.candidates.push({ event, content })
    }
    this.candidates.sort(
      (a, b) =>
        compare(a.event.uid, b.event.uid) || compare(a.content, b.content),
    )
  }

  canTake({ content }: Candidate<T>): boolean {
    return (this.left.get(content) ?? 0) > 0
  }

  take({ content }: Candidate<T>) {
    this.left.set(content, (this.left.get(content) ?? 0) - 1)
  }

  /** What is still in surplus, except the events already used. */
  takeRest(isUsed: (event: T) => boolean): Set<T> {
    const rest = new Set<T>()
    for (const candidate of this.candidates) {
      if (isUsed(candidate.event) || !this.canTake(candidate)) continue
      this.take(candidate)
      rest.add(candidate.event)
    }
    return rest
  }
}

/** Among twins, takes first the one whose uid is in surplus on both sides. */
const pairByUid = <T extends EventForChangeDetection>(
  removed: Surplus<T>,
  added: Surplus<T>,
): Map<T, T> => {
  const pairs = new Map<T, T>()
  const uidOf = ({ event }: Candidate<T>) => event.uid
  const addedByUid = groupBy(added.candidates, uidOf)

  for (const [uid, befores] of groupBy(removed.candidates, uidOf)) {
    const afters = addedByUid.get(uid) ?? []
    let next = 0
    for (const before of befores) {
      if (!removed.canTake(before)) continue
      while (next < afters.length && !added.canTake(afters[next])) next++
      if (next === afters.length) break
      const after = afters[next++]
      removed.take(before)
      added.take(after)
      pairs.set(before.event, after.event)
    }
  }

  return pairs
}

/**
 * Returns the list of differences between two arrays of events.
 *
 * A uid names a position in the school's file, not a class: it can change while
 * the class does not, or move to another class. So events with the same content
 * (title, location, start, end) are matched first, one with one, and the uid
 * only tells what became of the others. Three identical classes that become two
 * are a change, because one group lost its class.
 */
export const findEventChanges = <T extends EventForChangeDetection>(
  referenceDate: Date,
  oldArray: T[],
  newArray: T[],
): CalendarChange<T> => {
  const { oldRest, newRest } = withoutUntouched(oldArray, newArray)
  if (oldRest.length === 0 && newRest.length === 0) {
    return { oldItems: [], newItems: [], changedItems: [] }
  }

  const removed = new Surplus(oldRest, newRest)
  const added = new Surplus(newRest, oldRest)
  const pairs = pairByUid(removed, added)
  const pairedAfters = new Set(pairs.values())
  const gone = removed.takeRest((event) => pairs.has(event))
  const fresh = added.takeRest((event) => pairedAfters.has(event))

  const refMs = referenceDate.getTime()
  const isUpcoming = (event: T) => event.startsAt.getTime() >= refMs
  const changedItems: [T, T][] = []
  for (const before of oldRest) {
    const after = pairs.get(before)
    if (after && (isUpcoming(before) || isUpcoming(after))) {
      changedItems.push([before, after])
    }
  }

  return {
    oldItems: oldRest.filter((event) => gone.has(event) && isUpcoming(event)),
    newItems: newRest.filter((event) => fresh.has(event) && isUpcoming(event)),
    changedItems,
  }
}
