import { CalendarChange } from "modules/calendar-log/models/calendar-change"
import {
  CalendarEventCustomFields,
  EventSource,
} from "modules/fetch/models/event.model"
import {
  eventComparisonKey,
  eventContentEquals,
  isShownTheSame,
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
  /** What the school wrote, when `title` and `location` are cleaned. */
  source?: EventSource
  fields?: CalendarEventCustomFields | null
}

/** An event with its content (title, location, start, end) as a key. */
type Entry<T> = { event: T; content: string }

/** Identical classes share one key, which is much faster to compare and count. */
const createEntriesOf = () => {
  const keys = new Map<string, string>()
  return <T extends EventForChangeDetection>(events: T[]): Entry<T>[] =>
    events.map((event) => {
      const key = eventComparisonKey(event, true)
      const known = keys.get(key)
      if (known === undefined) keys.set(key, key)
      return { event, content: known ?? key }
    })
}

const byUid = <T extends EventForChangeDetection>({ event }: Entry<T>) =>
  event.uid
const byContent = <T>({ content }: Entry<T>) => content
const byUidAndContent = <T extends EventForChangeDetection>({
  event: { uid },
  content,
}: Entry<T>) => `${uid.length}:${uid}|${content}`

const countBy = <V>(values: V[], keyOf: (value: V) => string) => {
  const counts = new Map<string, number>()
  for (const value of values) {
    const key = keyOf(value)
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  return counts
}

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

/**
 * Takes out the events that are the next one of their uid in the other file.
 * Most events are, so that the rest of the work is on a few of them.
 */
const withoutUnchanged = <T extends EventForChangeDetection>(
  oldEvents: T[],
  newEvents: T[],
): [T[], T[]] => {
  const newByUid = groupBy(newEvents, ({ uid }) => uid)
  const nextOfUid = new Map<string, number>()
  const unchanged = new Set<T>()
  const oldRest = oldEvents.filter((event) => {
    const next = nextOfUid.get(event.uid) ?? 0
    const other = newByUid.get(event.uid)?.[next]
    if (!other || !eventContentEquals(event, other)) return true
    nextOfUid.set(event.uid, next + 1)
    unchanged.add(other)
    return false
  })
  return [oldRest, newEvents.filter((event) => !unchanged.has(event))]
}

/** What is left when each of `others` takes away one with its uid and content. */
const subtract = <T extends EventForChangeDetection>(
  entries: Entry<T>[],
  others: Entry<T>[],
) => {
  const counts = countBy(others, byUidAndContent)
  return entries.filter((entry) => {
    const key = byUidAndContent(entry)
    const count = counts.get(key) ?? 0
    if (count > 0) counts.set(key, count - 1)
    return count === 0
  })
}

const compare = (a: string, b: string) => (a === b ? 0 : a < b ? -1 : 1)

/**
 * The classes that one file has more times than the other. When it has three
 * identical classes and the other has two, one of the three is in surplus: all
 * three are candidates, and one can be taken.
 */
class Surplus<T extends EventForChangeDetection> {
  /** Sorted, so that the order of the file never decides between twins. */
  readonly candidates: Entry<T>[]
  private readonly left: Map<string, number>

  constructor(entries: Entry<T>[], others: Entry<T>[]) {
    this.left = countBy(entries, byContent)
    for (const { content } of others) {
      this.left.set(content, (this.left.get(content) ?? 0) - 1)
    }
    this.candidates = entries
      .filter((entry) => this.canTake(entry))
      .sort(
        (a, b) =>
          compare(a.event.uid, b.event.uid) || compare(a.content, b.content),
      )
  }

  canTake({ content }: Entry<T>): boolean {
    return (this.left.get(content) ?? 0) > 0
  }

  take({ content }: Entry<T>) {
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
  const addedByUid = groupBy(added.candidates, byUid)

  for (const [uid, befores] of groupBy(removed.candidates, byUid)) {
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
  const [oldEvents, newEvents] = withoutUnchanged(oldArray, newArray)
  const entriesOf = createEntriesOf()
  const oldEntries = entriesOf(oldEvents)
  const newEntries = entriesOf(newEvents)
  // Classes that share a uid can be in another order in the new file.
  const oldRest = subtract(oldEntries, newEntries)
  const newRest = subtract(newEntries, oldEntries)

  const removed = new Surplus(oldRest, newRest)
  const added = new Surplus(newRest, oldRest)
  const pairs = pairByUid(removed, added)
  const pairedAfters = new Set(pairs.values())
  const gone = removed.takeRest((event) => pairs.has(event))
  const fresh = added.takeRest((event) => pairedAfters.has(event))

  const refMs = referenceDate.getTime()
  const isUpcoming = (event: T) => event.startsAt.getTime() >= refMs
  const changedItems: [T, T][] = []
  for (const { event: before } of oldRest) {
    const after = pairs.get(before)
    if (
      after &&
      (isUpcoming(before) || isUpcoming(after)) &&
      !isShownTheSame(before, after)
    ) {
      changedItems.push([before, after])
    }
  }
  // In the order of the file.
  const upcomingOf = (rest: Entry<T>[], events: Set<T>) =>
    rest
      .map(({ event }) => event)
      .filter((event) => events.has(event) && isUpcoming(event))

  return {
    oldItems: upcomingOf(oldRest, gone),
    newItems: upcomingOf(newRest, fresh),
    changedItems,
  }
}
