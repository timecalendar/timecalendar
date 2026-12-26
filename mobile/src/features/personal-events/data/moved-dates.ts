import { isMovedBy } from "@timecalendar/client-core/events"

import { type DateOnScreen, isSamePlace, toSeenDate } from "./dates"

// An edit of the student can put a date in another event, on another day or at another
// hour. Every screen that is open on that date then follows it. An edit of another device
// is never told here: the screens find its dates again, or say that they changed.

/** Tells where an edit put a date. */
export type SayMoved = (from: DateOnScreen, to: DateOnScreen) => void

const listeners = new Set<SayMoved>()

export function tellMoved(from: DateOnScreen, to: DateOnScreen): void {
  if (isSamePlace(from, to)) return
  for (const listener of listeners) listener(from, to)
}

/** Runs an edit, and tells what it moved once it is written. A throw tells nothing. */
export function tellAfter<T>(edit: (say: SayMoved) => T): T {
  const moves: [from: DateOnScreen, to: DateOnScreen][] = []
  const result = edit((from, to) => void moves.push([from, to]))
  for (const [from, to] of moves) tellMoved(from, to)
  return result
}

/** Gives back what stops it. */
export function onMovedDate(listener: SayMoved): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Whether this is the date that the edit moved: another one can be on the same day. */
export const isMovedFrom = (date: DateOnScreen, from: DateOnScreen): boolean =>
  isMovedBy(toSeenDate(date), { from: toSeenDate(from), to: null })
