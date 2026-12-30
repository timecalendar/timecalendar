// Feature barrel: the public surface of the event-checklists cluster (ADR 024). The
// data/ and ui/ sub-barrels import their seams directly, never each other's barrel or
// this one (the no-self-barrel-cycle rule, B-2).
export {
  type ChecklistItem,
  type ChecklistProgress,
  type ChecklistProgressMap,
  loadChecklistProgress,
  loadTasksOfNow,
  loadTimetable,
  readChecklistProgress,
  saveTaskOwnersAtStart,
  type StudentTimetable,
  type TaskBook,
  useChecklistProgress,
} from "./data"
export {
  ChecklistProgressIndicator,
  checklistProgressLabel,
  type ChecklistProgressVariant,
  CircularProgressRing,
  type CircularProgressRingProps,
  EventChecklist,
} from "./ui"
