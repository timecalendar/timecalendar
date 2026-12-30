import {
  loadTasksOfNow,
  readTasks,
  type Task,
  type TaskBook,
  useTasks,
} from "./tasks"
import type { StudentTimetable } from "./timetable"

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

// Every read here asks for dates by their `eventKey`, and answers by the same key.
function progressOf(
  byDate: ReadonlyMap<string, readonly Task[]>,
  dateKeys: readonly string[],
): ChecklistProgressMap {
  const progress = new Map<string, ChecklistProgress>()
  for (const key of dateKeys) {
    const tasks = byDate.get(key)
    if (tasks) progress.set(key, countProgress(tasks))
  }
  return progress
}

/** One set-oriented checklist read, for a store that owns its own refresh. */
export function readChecklistProgress(
  dateKeys: readonly string[],
): ChecklistProgressMap {
  return progressOf(readTasks().byDate, dateKeys)
}

/** The same from the database itself, for a read without a screen. */
export function loadChecklistProgress(
  dateKeys: readonly string[],
  options?: {
    getTimetable?: (() => StudentTimetable) | undefined
    tasks?: TaskBook | undefined
  },
): ChecklistProgressMap {
  const book = options?.tasks ?? loadTasksOfNow(options?.getTimetable)
  return progressOf(book.byDate, dateKeys)
}

/** One reactive, set-oriented checklist read for a whole summary screen. */
export function useChecklistProgress(
  dateKeys: readonly string[],
): ChecklistProgressMap {
  const { byDate } = useTasks()
  // The same map for the same dates, which starts an effect of the widgets: the
  // compiler keeps it for a text, not for an array made again at each render.
  const key = dateKeys.join("\u0000")
  return progressOf(byDate, key.split("\u0000"))
}
