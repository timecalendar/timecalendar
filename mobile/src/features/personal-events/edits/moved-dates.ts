import { eventKey } from "@/features/calendar/data"
import type { DateOnScreen } from "@/features/personal-events/data"

// An edit can give a date another name: its series moved to another day, or it became an
// event of its own. The details that are open under the form then follow it, on their
// page as in the pane of a tablet.

type Listener = (from: DateOnScreen, to: DateOnScreen) => void

const listeners = new Set<Listener>()

export function tellMoved(from: DateOnScreen, to: DateOnScreen): void {
  if (eventKey(from) === eventKey(to) && from.family === to.family) return
  for (const listener of listeners) listener(from, to)
}

/** Gives back what stops it. */
export function onMovedDate(listener: Listener): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
