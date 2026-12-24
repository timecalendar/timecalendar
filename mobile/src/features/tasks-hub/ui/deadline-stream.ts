import {
  type HubTask,
  type LostExam,
  TASK_BUCKET_ORDER,
  type TaskBucketKey,
  type TaskGroups,
  type TaskWithoutClass,
  type UpcomingExam,
} from "@/features/tasks-hub/data"

import { overdueWindow } from "./overdue-window"

// The Tasks & Exams hub view model: exams and tasks stay in separate groups so
// checkable task lists can genuinely be completed down to zero, while upcoming
// exams stand out as milestones with their own graduation-cap grammar and
// countdown badges. A segmented filter narrows to Tasks or Exams.

export type StreamFilter = "all" | "tasks" | "exams"

export interface StreamSection {
  key: TaskBucketKey
  tasks: HubTask[]
  /** The rows this section stands for, older hidden overdue tasks included. */
  count: number
  /** Overdue only: how many older tasks the expander reveals (0: none). */
  hiddenCount: number
  /** Overdue only: whether the bucket is long enough to need an expander. */
  collapsible: boolean
}

export interface DeadlineStream {
  /** Upcoming exams, soonest first (empty under Tasks filter). */
  exams: UpcomingExam[]
  /** The marked exams whose class is gone (empty under Tasks filter). */
  examsWithoutClass: readonly LostExam[]
  /** Non-empty open task sections, in bucket order (empty under Exams filter). */
  sections: StreamSection[]
  /** The tasks without a class, the last group (empty under Exams filter). */
  withoutClass: TaskWithoutClass[]
  /** Ticked tasks for the collapsed Completed row (empty under Exams filter). */
  completed: HubTask[]
}

/** Which of the screen's states the hub is in (see the screen header). */
export interface StreamState {
  hasTasks: boolean
  /** One without a class counts: it is on the page. */
  hasExams: boolean
  /** Every task is ticked (C′). */
  allDone: boolean
  /** No task and no exam at all (D). */
  empty: boolean
  /** The filter only earns its place when both kinds exist. */
  showFilter: boolean
}

export function streamState(
  groups: TaskGroups,
  exams: readonly UpcomingExam[],
  examsWithoutClass: readonly LostExam[],
): StreamState {
  const hasExams = exams.length > 0 || examsWithoutClass.length > 0
  const hasTasks =
    groups.openCount > 0 ||
    groups.completed.length > 0 ||
    groups.withoutClass.length > 0
  return {
    hasTasks,
    hasExams,
    allDone: hasTasks && groups.openCount === 0,
    empty: !hasTasks && !hasExams,
    showFilter: hasTasks && hasExams,
  }
}

function chronologicalTask(a: HubTask, b: HubTask): number {
  const byStart = a.owner.startsAt.getTime() - b.owner.startsAt.getTime()
  if (byStart !== 0) return byStart
  const byOwner = a.owner.id.localeCompare(b.owner.id)
  return byOwner !== 0 ? byOwner : a.item.order - b.item.order
}

function chronologicalExam(a: UpcomingExam, b: UpcomingExam): number {
  const byStart = a.event.startsAt.getTime() - b.event.startsAt.getTime()
  return byStart !== 0 ? byStart : a.event.id.localeCompare(b.event.id)
}

export interface DeadlineStreamInput {
  groups: TaskGroups
  exams: readonly UpcomingExam[]
  examsWithoutClass: readonly LostExam[]
  now: Date
  zone: string
  filter: StreamFilter
  /** Whether the Overdue bucket shows its older tasks too. */
  showAllOverdue: boolean
}

export function buildDeadlineStream({
  groups,
  exams,
  examsWithoutClass,
  filter,
  showAllOverdue,
}: DeadlineStreamInput): DeadlineStream {
  const withTasks = filter !== "exams"
  const withExams = filter !== "tasks"

  const upcomingExams = withExams ? [...exams].sort(chronologicalExam) : []

  const sections = withTasks
    ? TASK_BUCKET_ORDER.flatMap((key): StreamSection[] => {
        const tasks =
          groups.open.find((bucket) => bucket.key === key)?.tasks ?? []
        if (tasks.length === 0) return []
        if (key === "overdue") {
          const overdue = overdueWindow(tasks, showAllOverdue)
          return [
            {
              key,
              tasks: overdue.shown,
              count: tasks.length,
              hiddenCount: overdue.hiddenCount,
              collapsible: overdue.collapsible,
            },
          ]
        }
        const sorted = [...tasks].sort(chronologicalTask)
        return [
          {
            key,
            tasks: sorted,
            count: sorted.length,
            hiddenCount: 0,
            collapsible: false,
          },
        ]
      })
    : []

  return {
    exams: upcomingExams,
    examsWithoutClass: withExams ? examsWithoutClass : [],
    sections,
    withoutClass: withTasks ? groups.withoutClass : [],
    completed: withTasks ? groups.completed : [],
  }
}
