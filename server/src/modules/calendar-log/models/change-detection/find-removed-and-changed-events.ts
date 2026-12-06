import { EventForChangeDetection } from "./find-event-changes"
import {
  buildEventIndex,
  eventComparisonKey,
  eventContentEquals,
} from "./event-comparison-utils"

/**
 * Process old events to identify which ones were removed or changed
 *
 * @param oldArray The old array of events
 * @param newArray The new array of events
 * @param compareWithContent Whether to compare by content instead of UID
 * @param referenceDate The reference date
 * @returns Object containing removed and changed items
 */
export const findRemovedAndChangedEvents = <T extends EventForChangeDetection>(
  oldArray: T[],
  newArray: T[],
  compareWithContent: boolean,
  referenceDate: Date,
): {
  oldItems: T[]
  changedItems: [T, T][]
} => {
  const oldItems: T[] = []
  const changedItems: [T, T][] = []
  const newEventsByKey = buildEventIndex(newArray, compareWithContent)
  const refMs = referenceDate.getTime()
  const len = oldArray.length

  for (let i = 0; i < len; i++) {
    const oldItem = oldArray[i]
    const correspondingNewEv = newEventsByKey.get(
      eventComparisonKey(oldItem, compareWithContent),
    )

    if (
      oldItem.startsAt.getTime() < refMs &&
      (!correspondingNewEv || correspondingNewEv.startsAt.getTime() < refMs)
    ) {
      continue
    }

    if (correspondingNewEv) {
      if (
        !compareWithContent &&
        !eventContentEquals(oldItem, correspondingNewEv)
      ) {
        changedItems.push([oldItem, correspondingNewEv])
      }
    } else {
      oldItems.push(oldItem)
    }
  }

  return { oldItems, changedItems }
}
