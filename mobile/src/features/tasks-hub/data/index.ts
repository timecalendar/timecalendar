// The tasks-hub data sub-barrel: the pure join / bucketing / exam selectors and
// the reactive hub read + the checklist writes it issues (through the
// event-checklists repository, never its own table writes).
export {
  foldText,
  hasExamKeyword,
  isExamEvent,
  resolveExamEvent,
} from "./exam-detection"
export type { LostExam } from "@/features/class-marks/data"
export {
  type TaskActions,
  type TaskChange,
  type TasksHub,
  type TasksHubOptions,
  UPCOMING_WINDOW_DAYS,
  useExamsWithoutClass,
  useTask,
  useTaskActions,
  useTasksHub,
} from "./hooks"
export {
  bucketOf,
  countUpcomingExamSubjects,
  type Countdown,
  countdownFor,
  groupTasks,
  type HiddenOwnerFilter,
  type HubTask,
  isNotFinished,
  isVisibleOwner,
  joinTasks,
  MAX_EXAMS,
  MAX_PICKER_EVENTS,
  selectDismissedUpcomingExams,
  selectExamsWithoutClass,
  selectPickerEvents,
  selectTasksWithoutClass,
  selectUpcomingExams,
  summarizeTasks,
  TASK_BUCKET_ORDER,
  type TaskBucket,
  type TaskBucketKey,
  type TaskGroups,
  type TasksSummary,
  type TaskWithoutClass,
  type UpcomingExam,
} from "./selectors"
export {
  type CountdownLabel,
  countdownLabel,
  eventWhen,
  formatShortDay,
  joinParts,
  savedClassWhen,
  type WhenParts,
} from "./format"
