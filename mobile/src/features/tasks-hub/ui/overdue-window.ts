import type { HubTask } from "@/features/tasks-hub/data"

// The Overdue bucket's view model. Unchecked tasks from past semesters pile up
// there, and an unbounded Overdue section pushes Today's tasks off screen. The
// bucket reads most recent first and shows only the latest few; the rest sit
// behind one expander row.

export const OVERDUE_VISIBLE_LIMIT = 5

export interface OverdueWindow {
  /** The tasks to render, most recently due first. */
  shown: HubTask[]
  /** How many older tasks the expander reveals (0: no expander). */
  hiddenCount: number
  /** Whether the bucket is long enough to need an expander at all. */
  collapsible: boolean
}

// Most recent owning event first; one event's items keep their checklist order.
function mostRecentFirst(a: HubTask, b: HubTask): number {
  const byStart = b.owner.startsAt.getTime() - a.owner.startsAt.getTime()
  if (byStart !== 0) return byStart
  const byOwner = a.owner.id.localeCompare(b.owner.id)
  return byOwner !== 0 ? byOwner : a.item.order - b.item.order
}

export function overdueWindow(
  tasks: readonly HubTask[],
  expanded: boolean,
): OverdueWindow {
  const sorted = [...tasks].sort(mostRecentFirst)
  const collapsible = sorted.length > OVERDUE_VISIBLE_LIMIT
  if (!collapsible || expanded) {
    return { shown: sorted, hiddenCount: 0, collapsible }
  }
  return {
    shown: sorted.slice(0, OVERDUE_VISIBLE_LIMIT),
    hiddenCount: sorted.length - OVERDUE_VISIBLE_LIMIT,
    collapsible,
  }
}
