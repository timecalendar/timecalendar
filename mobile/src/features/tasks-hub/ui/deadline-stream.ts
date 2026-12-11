import {
  bucketOf,
  type HubTask,
  TASK_BUCKET_ORDER,
  type TaskBucketKey,
  type TaskGroups,
  type UpcomingExam,
} from "@/features/tasks-hub/data"

import { overdueWindow } from "./overdue-window"

// The Tasks screen's view model: ONE chronological stream of everything that
// is due. Open tasks keep their bucket (Overdue / Today / This week / Later)
// and the upcoming exams join the same buckets by their own start, so an exam
// on Monday sits between Friday's homework and Tuesday's lab. A segmented
// filter narrows the stream to tasks or exams without changing the buckets.

export type StreamFilter = "all" | "tasks" | "exams"

export type StreamEntry =
  | { kind: "task"; key: string; task: HubTask }
  | { kind: "exam"; key: string; exam: UpcomingExam }

export interface StreamSection {
  key: TaskBucketKey
  entries: StreamEntry[]
  /** The rows this section stands for, older hidden overdue tasks included. */
  count: number
  /** Overdue only: how many older tasks the expander reveals (0: none). */
  hiddenCount: number
  /** Overdue only: whether the bucket is long enough to need an expander. */
  collapsible: boolean
}

export interface DeadlineStream {
  /** Non-empty sections, in bucket order. */
  sections: StreamSection[]
  /** Ticked tasks for the collapsed Completed row (none under Exams). */
  completed: HubTask[]
}

/** Which of the screen's states the hub is in (see the screen header). */
export interface StreamState {
  hasTasks: boolean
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
): StreamState {
  const hasExams = exams.length > 0
  const hasTasks = groups.openCount > 0 || groups.completed.length > 0
  return {
    hasTasks,
    hasExams,
    allDone: hasTasks && groups.openCount === 0,
    empty: !hasTasks && !hasExams,
    showFilter: hasTasks && hasExams,
  }
}

function startOf(entry: StreamEntry): number {
  return entry.kind === "task"
    ? entry.task.owner.startsAt.getTime()
    : entry.exam.event.startsAt.getTime()
}

// Soonest first. At the same start the exam leads (its own tasks follow it),
// then tasks keep their owner's checklist order.
function chronological(a: StreamEntry, b: StreamEntry): number {
  const byStart = startOf(a) - startOf(b)
  if (byStart !== 0) return byStart
  if (a.kind !== b.kind) return a.kind === "exam" ? -1 : 1
  if (a.kind === "task" && b.kind === "task") {
    const byOwner = a.task.owner.id.localeCompare(b.task.owner.id)
    return byOwner !== 0 ? byOwner : a.task.item.order - b.task.item.order
  }
  return a.key.localeCompare(b.key)
}

const taskEntry = (task: HubTask): StreamEntry => ({
  kind: "task",
  key: `task-${task.item.uuid}`,
  task,
})

const examEntry = (exam: UpcomingExam): StreamEntry => ({
  kind: "exam",
  key: `exam-${exam.event.id}`,
  exam,
})

export interface DeadlineStreamInput {
  groups: TaskGroups
  exams: readonly UpcomingExam[]
  now: Date
  zone: string
  filter: StreamFilter
  /** Whether the Overdue bucket shows its older tasks too. */
  showAllOverdue: boolean
}

export function buildDeadlineStream({
  groups,
  exams,
  now,
  zone,
  filter,
  showAllOverdue,
}: DeadlineStreamInput): DeadlineStream {
  const withTasks = filter !== "exams"
  const withExams = filter !== "tasks"

  const examsByBucket = new Map<TaskBucketKey, StreamEntry[]>()
  if (withExams) {
    for (const exam of exams) {
      // An exam is never overdue: the hub only lists exams not yet over.
      const bucket = bucketOf(exam.event, now, zone)
      const key = bucket === "overdue" ? "today" : bucket
      examsByBucket.set(key, [
        ...(examsByBucket.get(key) ?? []),
        examEntry(exam),
      ])
    }
  }

  const sections = TASK_BUCKET_ORDER.flatMap((key): StreamSection[] => {
    const tasks = withTasks
      ? (groups.open.find((bucket) => bucket.key === key)?.tasks ?? [])
      : []
    if (key === "overdue") {
      if (tasks.length === 0) return []
      const overdue = overdueWindow(tasks, showAllOverdue)
      return [
        {
          key,
          entries: overdue.shown.map(taskEntry),
          count: tasks.length,
          hiddenCount: overdue.hiddenCount,
          collapsible: overdue.collapsible,
        },
      ]
    }
    const entries = [
      ...tasks.map(taskEntry),
      ...(examsByBucket.get(key) ?? []),
    ].sort(chronological)
    if (entries.length === 0) return []
    return [
      {
        key,
        entries,
        count: entries.length,
        hiddenCount: 0,
        collapsible: false,
      },
    ]
  })

  return { sections, completed: withTasks ? groups.completed : [] }
}
