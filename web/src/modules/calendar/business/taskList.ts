import type { ClassCopy } from "@timecalendar/client-core/classes"
import type { SavedCalendar, WorkspaceEvent } from "../types"
import { classOfTask, type Task, type WorkspaceTasks } from "./tasks"
import { mergeVisibleEvents } from "./workspaceEvents"

// The page of the tasks. Every task of the browser is on it exactly once.

/** The tasks of one class or one event of the student's own. */
export type TaskGroup = {
  key: string
  title: string
  start: string
  end: string | null
  allDay: boolean
  color?: string
  /** What the page opens; null when there are no details to open. */
  event: WorkspaceEvent | null
  tasks: readonly Task[]
}

export type TaskList = {
  /** The closest first. */
  upcoming: readonly TaskGroup[]
  /** The latest first. */
  past: readonly TaskGroup[]
  /** "Tasks without a class", by the date of the class they had. */
  withoutClass: readonly Task[]
}

/**
 * The classes that have tasks, in every calendar and hidden ones too, as the
 * timetable would show them. A class of two calendars is that of the one shown.
 */
export function collectTaskClasses(
  { classes }: WorkspaceTasks,
  calendars: readonly SavedCalendar[],
): WorkspaceEvent[] {
  const byId = new Map(calendars.map((calendar) => [calendar.id, calendar]))
  return classes.flatMap(({ events }) => {
    const event =
      events.find(({ calendarId }) => byId.get(calendarId)?.visible) ??
      events[0]
    const calendar = byId.get(event.calendarId)
    return calendar
      ? mergeVisibleEvents([{ ...calendar, visible: true }], () => [event])
      : []
  })
}

const groupOfEvent = (
  event: WorkspaceEvent,
  tasks: readonly Task[],
): TaskGroup => ({
  key: event.key,
  title: event.title,
  start: event.start,
  end: event.end,
  allDay: event.allDay,
  color: event.color,
  // An event of the student with no date left has no details to open.
  event: event.personalId !== undefined && event.isHidden ? null : event,
  tasks,
})

/** While a calendar loads, its tasks are shown by the copy of their class. */
function groupByCopy(tasks: readonly Task[]): TaskGroup[] {
  const groups = new Map<string, { copy: ClassCopy; tasks: Task[] }>()
  for (const task of tasks) {
    const copy = classOfTask(task)
    if (!copy) continue
    const key = `${copy.uid} ${copy.titleKey} ${copy.start}`
    const group = groups.get(key)
    if (group) group.tasks.push(task)
    else groups.set(key, { copy, tasks: [task] })
  }
  return [...groups].map(([key, { copy, tasks: own }]) => ({
    key,
    title: copy.title.trim(),
    start: copy.start,
    end: copy.end,
    allDay: false,
    event: null,
    tasks: own,
  }))
}

const startOf = ({ start }: { start: string }) => Date.parse(start)

/** `events` are the classes and the student's own events that have tasks. */
export function buildTaskList(
  events: readonly WorkspaceEvent[],
  { tasksOf, withoutOwner, isTimetableKnown }: WorkspaceTasks,
  now: Date,
): TaskList {
  const isWaiting = (task: Task) =>
    !isTimetableKnown && classOfTask(task) !== null
  const groups = [
    ...events.map((event) => groupOfEvent(event, tasksOf(event))),
    ...groupByCopy(withoutOwner.filter(isWaiting)),
  ].sort((a, b) => startOf(a) - startOf(b))
  const isPast = ({ start, end }: TaskGroup) =>
    Date.parse(end ?? start) <= now.getTime()
  const dateOf = (task: Task) => {
    const copy = classOfTask(task)
    return copy ? startOf(copy) : Number.POSITIVE_INFINITY
  }
  return {
    upcoming: groups.filter((group) => !isPast(group)),
    past: groups.filter(isPast).reverse(),
    withoutClass: withoutOwner
      .filter((task) => !isWaiting(task))
      .sort((a, b) => {
        const [first, second] = [dateOf(a), dateOf(b)]
        return first === second ? 0 : first < second ? -1 : 1
      }),
  }
}
