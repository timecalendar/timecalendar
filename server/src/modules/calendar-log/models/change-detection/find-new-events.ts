import { EventForChangeDetection } from "./find-event-changes"
import { buildEventIndex, eventComparisonKey } from "./event-comparison-utils"

/**
 * Process new events to identify which ones are truly new (not in old array)
 *
 * @param oldArray The old array of events
 * @param newArray The new array of events
 * @param compareWithContent Whether to compare by content instead of UID
 * @param referenceDate The reference date
 * @returns Array of new events
 */
export const findNewEvents = <T extends EventForChangeDetection>(
  oldArray: T[],
  newArray: T[],
  compareWithContent: boolean,
  referenceDate: Date,
): T[] => {
  const newItems: T[] = []
  const oldEventsByKey = buildEventIndex(oldArray, compareWithContent)
  const refMs = referenceDate.getTime()
  const len = newArray.length

  for (let i = 0; i < len; i++) {
    const newItem = newArray[i]
    if (newItem.startsAt.getTime() < refMs) continue
    if (!oldEventsByKey.has(eventComparisonKey(newItem, compareWithContent))) {
      newItems.push(newItem)
    }
  }

  return newItems
}
