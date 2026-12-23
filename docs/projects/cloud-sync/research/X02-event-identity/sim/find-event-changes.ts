import type { CalendarChange } from "modules/calendar-log/models/calendar-change"
import {
  eventComparisonKey,
  eventContentEquals,
} from "./event-comparison-utils.ts"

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

const diffByContent = <T extends EventForChangeDetection>(
  refMs: number,
  oldArray: T[],
  newArray: T[],
  oldKeys: string[],
  newKeys: string[],
): CalendarChange<T> => {
  const newSet = new Set<string>(newKeys)
  const oldSet = new Set<string>(oldKeys)

  const oldItems: T[] = []
  for (let i = 0; i < oldArray.length; i++) {
    const oldItem = oldArray[i]
    if (oldItem.startsAt.getTime() < refMs) continue
    if (!newSet.has(oldKeys[i])) {
      oldItems.push(oldItem)
    }
  }

  const newItems: T[] = []
  for (let i = 0; i < newArray.length; i++) {
    const newItem = newArray[i]
    if (newItem.startsAt.getTime() < refMs) continue
    if (!oldSet.has(newKeys[i])) {
      newItems.push(newItem)
    }
  }

  return { oldItems, newItems, changedItems: [] }
}

/**
 * Returns the list of differences between two arrays of events.
 *
 * The comparison between the events is made with their uid.
 * If the old and new elements are similar, the comparison is made
 * with their content (title, location, start, end). This allows to deal
 * with cases where providers return a different uid for the same event.
 */
export const findEventChanges = <T extends EventForChangeDetection>(
  referenceDate: Date,
  oldArray: T[],
  newArray: T[],
  compareWithContent = false,
): CalendarChange<T> => {
  const refMs = referenceDate.getTime()

  if (compareWithContent) {
    const oldKeys = new Array<string>(oldArray.length)
    for (let i = 0; i < oldArray.length; i++) {
      oldKeys[i] = eventComparisonKey(oldArray[i], true)
    }
    const newKeys = new Array<string>(newArray.length)
    for (let i = 0; i < newArray.length; i++) {
      newKeys[i] = eventComparisonKey(newArray[i], true)
    }
    return diffByContent(refMs, oldArray, newArray, oldKeys, newKeys)
  }

  // Pass 1: UID-based diff with single map per side
  const newByUid = new Map<string, T>()
  for (let i = 0; i < newArray.length; i++) {
    const ev = newArray[i]
    if (!newByUid.has(ev.uid)) newByUid.set(ev.uid, ev)
  }

  const oldUids = new Set<string>()
  const oldItems: T[] = []
  const changedItems: [T, T][] = []

  for (let i = 0; i < oldArray.length; i++) {
    const oldItem = oldArray[i]
    oldUids.add(oldItem.uid)
    const correspondingNewEv = newByUid.get(oldItem.uid)

    if (
      oldItem.startsAt.getTime() < refMs &&
      (!correspondingNewEv || correspondingNewEv.startsAt.getTime() < refMs)
    ) {
      continue
    }

    if (correspondingNewEv) {
      if (!eventContentEquals(oldItem, correspondingNewEv)) {
        changedItems.push([oldItem, correspondingNewEv])
      }
    } else {
      oldItems.push(oldItem)
    }
  }

  const newItems: T[] = []
  for (let i = 0; i < newArray.length; i++) {
    const newItem = newArray[i]
    if (newItem.startsAt.getTime() < refMs) continue
    if (!oldUids.has(newItem.uid)) {
      newItems.push(newItem)
    }
  }

  // Bad-iCal check (providers regenerating UIDs on every fetch):
  // compute content keys ONCE and reuse them directly for content fallback.
  const threshold = Math.max(5, Math.ceil(newArray.length / 2))
  if (newItems.length >= threshold) {
    const oldItemContentKeys = new Set<string>()
    for (let i = 0; i < oldItems.length; i++) {
      oldItemContentKeys.add(eventComparisonKey(oldItems[i], true))
    }

    let matched = 0
    for (let i = 0; i < newItems.length; i++) {
      if (oldItemContentKeys.has(eventComparisonKey(newItems[i], true))) {
        matched++
      }
    }

    if (matched > threshold) {
      const oldKeys = new Array<string>(oldArray.length)
      for (let i = 0; i < oldArray.length; i++) {
        oldKeys[i] = eventComparisonKey(oldArray[i], true)
      }
      const newKeys = new Array<string>(newArray.length)
      for (let i = 0; i < newArray.length; i++) {
        newKeys[i] = eventComparisonKey(newArray[i], true)
      }
      return diffByContent(refMs, oldArray, newArray, oldKeys, newKeys)
    }
  }

  return { oldItems, newItems, changedItems }
}
