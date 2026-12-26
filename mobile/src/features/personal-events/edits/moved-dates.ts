import { type DateOnScreen, isSamePlace } from "@/features/personal-events/data"

// An edit can put a date in another event, on another day or at another hour. The details
// that are open under the form then follow it, on their page as in the pane of a tablet.

type Listener = (from: DateOnScreen, to: DateOnScreen) => void

const listeners = new Set<Listener>()

export function tellMoved(from: DateOnScreen, to: DateOnScreen): void {
  if (isSamePlace(from, to)) return
  for (const listener of listeners) listener(from, to)
}

/** Gives back what stops it. */
export function onMovedDate(listener: Listener): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
