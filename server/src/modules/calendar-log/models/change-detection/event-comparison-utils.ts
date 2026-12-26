import { EventForChangeDetection } from "./find-event-changes"

/**
 * The words of the school, not the cleaned ones: a class must not look changed
 * on the day we learn to read its school better.
 */
const titleOf = (event: EventForChangeDetection) =>
  event.source ? event.source.title : event.title
const locationOf = (event: EventForChangeDetection) =>
  event.source ? event.source.location : event.location
const isCanceled = (event: EventForChangeDetection) =>
  event.fields?.canceled === true

/**
 * The school changed something that the app does not show. An event kept from
 * before the readers can have a title that was cleaned already beside a place
 * that was not: each of them is compared with both forms.
 */
export const isShownTheSame = (
  before: EventForChangeDetection,
  after: EventForChangeDetection,
) =>
  before.startsAt.getTime() === after.startsAt.getTime() &&
  before.endsAt.getTime() === after.endsAt.getTime() &&
  (before.title === after.title ||
    (!before.source && before.title === titleOf(after))) &&
  (before.location === after.location ||
    (!before.source && before.location === locationOf(after))) &&
  isCanceled(before) === isCanceled(after)

/**
 * Compare events by their contents (title, location, start, end, cancelled)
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
  titleOf(a) === titleOf(b) &&
  locationOf(a) === locationOf(b) &&
  isCanceled(a) === isCanceled(b)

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
  const title = titleOf(event) ?? ""
  const location = locationOf(event)
  const locationPart =
    location === null ? "N" : location === undefined ? "U" : `S:${location}`
  return `${isCanceled(event) ? "C" : ""}${event.startsAt.getTime()}|${event.endsAt.getTime()}|${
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
