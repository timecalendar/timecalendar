import type { ClassCopy } from "@timecalendar/client-core/classes"
import type { DateOf, Day } from "@timecalendar/client-core/events"
import {
  type MatchedTasks,
  matchTasks,
  type OwnedTask,
  type TaskCount,
  taskCountOf,
} from "@timecalendar/client-core/tasks"
import type { TaskRow } from "../store/workspaceRows"
import type { EventRepeat, WorkspaceEvent, WorkspaceState } from "../types"
import {
  asSchoolGives,
  type MarkableClass,
  readTimetable,
  type SchoolClass,
} from "./classMarks"
import { keyOfDate } from "./personalEvents"

// The student's tasks, given to their class or their event with the shared
// rules: a task follows its class when the school moves it.

/** A task with its owner written as in an account. */
export type Task = OwnedTask & Pick<TaskRow, "done" | "text">

/** What a task can belong to: a class, or an event of the student's own. */
export type TaskTarget = MarkableClass & {
  personalId?: string
  day?: Day
  dateOf?: DateOf
  repeat?: EventRepeat
}

const taskOf = ({ owner, ...row }: TaskRow): Task => ({
  ...row,
  owner:
    typeof owner === "string"
      ? { personalEvent: owner }
      : "uid" in owner
        ? { class: owner }
        : // An id alone, or what a newer version wrote.
          owner,
})

/** The row of a task. */
export const rowOfTask = ({ owner, ...task }: Task): TaskRow => ({
  ...task,
  owner:
    "class" in owner
      ? owner.class
      : "personalEvent" in owner
        ? owner.personalEvent
        : owner,
})

type Matched = MatchedTasks<Task, SchoolClass>
export type WorkspaceTasks = Pick<Matched, "classes" | "personalEvents"> & {
  withoutOwner: readonly Task[]
  /**
   * Every saved calendar has its classes. Until then, a class that is not found
   * may only be on its way.
   */
  isTimetableKnown: boolean
  /** In order. */
  tasksOf: (event: TaskTarget) => readonly Task[]
}

/** With the tasks being edited that another tab removed: they stay on screen. */
export const withEditedTasks = (
  rows: readonly TaskRow[],
  edited: readonly Task[],
): readonly TaskRow[] => {
  const removed = edited.filter(({ id }) => rows.every((row) => row.id !== id))
  return removed.length > 0 ? [...rows, ...removed.map(rowOfTask)] : rows
}

/** `calendars` is the whole saved list: a missing one counts as removed. */
export function matchWorkspaceTasks(
  rows: readonly TaskRow[],
  calendars: readonly { id: string; token: string }[],
  timetables: WorkspaceState["eventCache"],
  events: readonly { id: string }[],
): WorkspaceTasks {
  const isTimetableKnown = calendars.every(({ token }) => timetables[token])
  // Most students have none: the timetable is not read then.
  if (rows.length === 0)
    return {
      classes: [],
      personalEvents: new Map(),
      withoutOwner: [],
      isTimetableKnown,
      tasksOf: () => [],
    }
  const { tasksOfClass, ...matched } = matchTasks(
    rows.map(taskOf),
    readTimetable(calendars, timetables),
    events,
  )
  return {
    ...matched,
    isTimetableKnown,
    tasksOf: (event) =>
      event.personalId === undefined
        ? tasksOfClass(asSchoolGives(event))
        : (matched.personalEvents.get(event.personalId) ?? []),
  }
}

/**
 * The tasks of an event that repeats are on its first date, and on no other. When a
 * changed date is the first, its own tasks come before those of its series. `firstDates`
 * has each event of a series, by its id.
 */
export function tasksByDate(
  tasks: WorkspaceTasks,
  firstDates: ReadonlyMap<string, WorkspaceEvent>,
): WorkspaceTasks {
  if (firstDates.size === 0) return tasks
  const byKey = new Map<string, readonly Task[]>()
  for (const [id, date] of firstDates) {
    const own = tasks.personalEvents.get(id) ?? []
    const others = byKey.get(date.key) ?? []
    byKey.set(
      date.key,
      date.personalId === id ? [...own, ...others] : [...others, ...own],
    )
  }
  return {
    ...tasks,
    tasksOf: (event) => {
      const { personalId: id, day } = event
      return id !== undefined && firstDates.has(id)
        ? (byKey.get(keyOfDate({ id, day })) ?? [])
        : tasks.tasksOf(event)
    },
  }
}

/** Puts "2/5" on each event that has tasks. The others stay the same objects. */
export function withTaskCounts(
  events: WorkspaceEvent[],
  { classes, personalEvents }: WorkspaceTasks,
): WorkspaceEvent[] {
  if (classes.length + personalEvents.size === 0) return events
  const keyOf = (event: MarkableClass) => {
    const { calendarId, uid, start, title } = asSchoolGives(event)
    return `${calendarId}:${uid}:${start}:${title}`
  }
  const ofClasses = new Map<string, TaskCount | null>(
    classes.flatMap((own) =>
      own.events.map((event) => [keyOf(event), taskCountOf(own.tasks)]),
    ),
  )
  return events.map((event) => {
    const taskCount =
      event.personalId === undefined
        ? ofClasses.get(keyOf(event))
        : taskCountOf(personalEvents.get(event.personalId) ?? [])
    return taskCount ? { ...event, taskCount } : event
  })
}

/** The copy of its class that a task keeps; null for another owner. */
export const classOfTask = ({ owner }: Task): ClassCopy | null =>
  "class" in owner ? owner.class : null

/** The tasks that have a class, and would have none without this calendar. */
export function countTasksLeftBy(
  calendarId: string,
  rows: readonly TaskRow[],
  calendars: readonly { id: string; token: string }[],
  timetables: WorkspaceState["eventCache"],
  events: readonly { id: string }[],
): number {
  const withoutOwner = (saved: typeof calendars) =>
    matchWorkspaceTasks(rows, saved, timetables, events).withoutOwner
  const already = new Set(withoutOwner(calendars).map(({ id }) => id))
  const others = calendars.filter(({ id }) => id !== calendarId)
  return withoutOwner(others).filter(({ id }) => !already.has(id)).length
}
