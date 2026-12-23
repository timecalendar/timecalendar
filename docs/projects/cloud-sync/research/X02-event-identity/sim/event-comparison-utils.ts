import type { EventForChangeDetection } from "./find-event-changes"

/**
 * Compare events by their contents (title, location, start, end)
 *
 * @param a The first event
 * @param b The second event
 */
export const eventContentEquals = (
  a: EventForChangeDetection,
  b: EventForChangeDetection,
) =>
  a.startsAt.getTime() === b.startsAt.getTime() &&
  a.endsAt.getTime() === b.endsAt.getTime() &&
  a.title === b.title &&
  a.location === b.location

/**
 * Compare events by their uids, or by their contents
 *
 * @param a The first event
 * @param b The second event
 * @param compareWithContent True if the contents should be compared. Defaults to false
 */
export const eventEquals = (
  a: EventForChangeDetection,
  b: EventForChangeDetection,
  compareWithContent = false,
) => {
  if (compareWithContent) {
    return eventContentEquals(a, b)
  }
  return a.uid === b.uid
}

/**
 * Injective, allocation-light comparison key.
 * Length-prefixing `title` and distinguishing `null` vs string `location` makes
 * it collision-free for arbitrary characters while avoiding `JSON.stringify`
 * array allocations on hot diff loops.
 */
export const eventComparisonKey = (
  event: EventForChangeDetection,
  compareWithContent = false,
): string => {
  if (!compareWithContent) return event.uid
  const title = event.title ?? ""
  const locationPart =
    event.location === null
      ? "N"
      : event.location === undefined
        ? "U"
        : `S:${event.location}`
  return `${event.startsAt.getTime()}|${event.endsAt.getTime()}|${
    title.length
  }:${title}|${locationPart}`
}

/** Retain the first event for each key to preserve the previous Array.find semantics. */
export const buildEventIndex = <T extends EventForChangeDetection>(
  events: T[],
  compareWithContent = false,
) => {
  const index = new Map<string, T>()
  const len = events.length
  for (let i = 0; i < len; i++) {
    const event = events[i]
    const key = eventComparisonKey(event, compareWithContent)
    // Keep the first match to preserve the previous Array.find semantics.
    if (!index.has(key)) index.set(key, event)
  }
  return index
}

/**
 * Check if an event is in the past relative to the reference time
 *
 * @param event The event to check
 * @param referenceDate The reference date
 */
export const isEventInPast = (
  event: EventForChangeDetection,
  referenceDate: Date,
): boolean => {
  return event.startsAt.getTime() < referenceDate.getTime()
}

/**
 * Check if a pair of events (old and potentially new) should be skipped because they are in the past
 *
 * @param oldEvent The old event
 * @param newEvent The corresponding new event (if found)
 * @param referenceDate The reference date
 */
export const shouldSkipPastEventPair = (
  oldEvent: EventForChangeDetection,
  newEvent: EventForChangeDetection | undefined,
  referenceDate: Date,
): boolean => {
  const refMs = referenceDate.getTime()
  return (
    oldEvent.startsAt.getTime() < refMs &&
    (!newEvent || newEvent.startsAt.getTime() < refMs)
  )
}
