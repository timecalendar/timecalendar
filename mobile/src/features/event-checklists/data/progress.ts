import { readTasks, type Task, useTasks } from "./tasks"

export interface ChecklistProgress {
  completed: number
  total: number
  isComplete: boolean
}

export type ChecklistProgressMap = ReadonlyMap<string, ChecklistProgress>

function countProgress(tasks: readonly Task[]): ChecklistProgress {
  const completed = tasks.filter(({ item }) => item.isChecked).length
  return {
    completed,
    total: tasks.length,
    isComplete: completed === tasks.length,
  }
}

function progressOf(
  byEvent: ReadonlyMap<string, readonly Task[]>,
  eventUids: readonly string[],
): ChecklistProgressMap {
  const progress = new Map<string, ChecklistProgress>()
  for (const uid of eventUids) {
    const tasks = byEvent.get(uid.trim())
    if (tasks) progress.set(uid.trim(), countProgress(tasks))
  }
  return progress
}

/** One set-oriented checklist read, for a store that owns its own refresh. */
export async function readChecklistProgress(
  eventUids: readonly string[],
): Promise<ChecklistProgressMap> {
  return progressOf(readTasks().byEvent, eventUids)
}

/** One reactive, set-oriented checklist read for a whole summary screen. */
export function useChecklistProgress(
  eventUids: readonly string[],
): ChecklistProgressMap {
  const { byEvent } = useTasks()
  // The same map for the same events, which starts an effect of the widgets: the
  // compiler keeps it for a text, not for an array made again at each render.
  const key = eventUids.join("\u0000")
  return progressOf(byEvent, key.split("\u0000"))
}
