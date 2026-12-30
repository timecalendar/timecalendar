// What the other features use of the tasks. The ui/ of this feature reads this file,
// never the feature barrel (no import cycle).
export { replaceTimetable, saveTaskOwnersAtStart } from "./class-copies"
export {
  type ChecklistActions,
  useChecklist,
  useChecklistActions,
} from "./hooks"
export { type ImportedTask, importTasks } from "./import"
export {
  type ChecklistProgress,
  type ChecklistProgressMap,
  loadChecklistProgress,
  readChecklistProgress,
  useChecklistProgress,
} from "./progress"
export { findPickedClass, type PickedClass } from "./picked-class"
export {
  addTask,
  attachTask,
  removeTask,
  reorderTasks,
  setTaskDone,
  setTaskText,
  type TaskTarget,
  type TaskUndo,
  undoTaskEdit,
} from "./repository"
export {
  countTasksOnlyOn,
  loadTasksOfNow,
  readTasks,
  type Task,
  type TaskBook,
  type TaskPlace,
  type TasksSnapshot,
  useTasks,
} from "./tasks"
export { loadTimetable, type StudentTimetable } from "./timetable"
export type { ChecklistItem } from "./types"
