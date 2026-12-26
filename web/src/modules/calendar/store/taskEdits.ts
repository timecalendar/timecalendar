import { copyClass } from "@timecalendar/client-core/classes"
import type { SeenDate } from "@timecalendar/client-core/events"
import {
  cleanTaskText,
  moveTask as findMove,
  type PlacedTask,
  placeTask,
  validateTaskText,
} from "@timecalendar/client-core/tasks"
import {
  asSchoolGives,
  canCopy,
  findClassNow,
  readTimetable,
} from "../business/classMarks"
import { seenDateOf } from "../business/personalEvents"
import {
  matchWorkspaceTasks,
  rowOfTask,
  type Task,
  type TaskTarget,
} from "../business/tasks"
import { holdDate, isOnlyDate } from "./seriesEdits"
import { EventChangedError } from "./storeErrors"
import { hasOwner, newId } from "./workspaceEdits"
import { type EventCache, mergeTimetables } from "./workspaceView"
import type { WorkspaceTransaction, WorkspaceWork } from "./workspaceWriter"

// Every edit of a task, as work for the one write function. `held` are the
// timetables of this tab, which a full storage did not save.

async function readTasks(tx: WorkspaceTransaction, held: EventCache = {}) {
  const calendars = await tx.all("calendars")
  const timetables = mergeTimetables(
    await tx.all("timetables"),
    held,
    calendars,
  )
  const { tasksOf } = matchWorkspaceTasks(
    await tx.all("tasks"),
    calendars,
    timetables,
    await tx.all("personalEvents"),
  )
  return { tasksOf, timetable: readTimetable(calendars, timetables) }
}

const savePositions = async (
  tx: WorkspaceTransaction,
  placed: readonly PlacedTask[],
) => {
  for (const { id, position } of placed) await tx.set("tasks", id, { position })
}

/**
 * The event of the student that a task is for, at the date `on` or at the one of the
 * screen. A date that a series gives becomes one. Throws when that date is gone, or is on
 * another day: nothing is asked, so a task never goes where the student did not see it.
 */
async function findEvent(
  tx: WorkspaceTransaction,
  { personalId, ...shown }: TaskTarget & { personalId: string },
  on: SeenDate | undefined,
): Promise<string> {
  const event = await holdDate(tx, on ?? seenDateOf(personalId, shown))
  if (!event) throw new EventChangedError()
  return event
}

/**
 * The end of the list of a class or an event, and what makes a task belong to it. Null
 * when no copy can be made of the class.
 */
async function findPlace(
  tx: WorkspaceTransaction,
  id: string,
  shown: TaskTarget,
  held?: EventCache,
  on?: SeenDate,
) {
  const { personalId } = shown
  const event =
    personalId === undefined
      ? null
      : await findEvent(tx, { ...shown, personalId }, on)
  const target = event ? { ...shown, personalId: event } : shown
  const { tasksOf, timetable } = await readTasks(tx, held)
  const others = tasksOf(target).filter((task) => task.id !== id)
  const placed = placeTask(others, id, others.length)
  const place = {
    position: placed.find((task) => task.id === id)!.position,
    /** The other tasks to save, when there was no room. */
    moved: placed.filter((task) => task.id !== id),
  }
  if (event) return { ...place, owner: event }
  // The screen can be older than a refresh that moved the class.
  const now = findClassNow(asSchoolGives(target), timetable)
  const owner = canCopy(now) ? copyClass(now, timetable) : null
  return owner && { ...place, owner }
}

/**
 * Adds a task at the end. Resolves to false when its class cannot be copied, or
 * its text cannot be saved.
 */
export const addTask =
  (
    target: TaskTarget,
    typed: string,
    held?: EventCache,
    /** The date that it was typed on, when it was left there and not submitted. */
    on?: SeenDate,
  ): WorkspaceWork<boolean> =>
  async (tx) => {
    if (validateTaskText(typed)) return false
    const id = newId()
    const place = await findPlace(tx, id, target, held, on)
    if (!place) return false
    const { owner, position, moved } = place
    await savePositions(tx, moved)
    const text = cleanTaskText(typed)
    await tx.add("tasks", { id, owner, text, done: false, position })
    return true
  }

/**
 * Changes the text of a task, as the screen shows it. One that was removed while
 * the student typed is added again, as `again`: what is typed is never lost. Not when the
 * event of the student that had it on the date `on` is gone too, or is not on that day any
 * more: the text then stays in its field.
 */
export const saveTaskText =
  (
    shown: Task,
    typed: string,
    again = newId(),
    on: SeenDate | null = null,
  ): WorkspaceWork<boolean> =>
  async (tx) => {
    if (validateTaskText(typed)) return false
    const text = cleanTaskText(typed)
    for (const id of [shown.id, again])
      if (await tx.get("tasks", id)) {
        await tx.set("tasks", id, { text })
        return true
      }
    const row = { ...rowOfTask(shown), id: again, text }
    // The tasks of a series show on its first date, which can be another one since.
    const { owner } = row
    const isThere =
      typeof owner === "string"
        ? on !== null && (await isOnlyDate(tx, owner, on))
        : await hasOwner(tx, row)
    if (!isThere) throw new EventChangedError()
    await tx.add("tasks", row)
    return true
  }

/** Ticks a task or not. Nothing when it no longer exists. */
export const setTaskDone =
  (id: string, done: boolean): WorkspaceWork<void> =>
  (tx) =>
    tx.set("tasks", id, { done })

/** Where a task is in the list of its class or event, from 1. */
export type TaskPlace = { rank: number; total: number }

/**
 * One place up or down in the list of its class or event. Resolves to its new
 * place, or to null when it did not move.
 */
export const moveTask =
  (
    target: TaskTarget,
    id: string,
    direction: "down" | "up",
    held?: EventCache,
  ): WorkspaceWork<TaskPlace | null> =>
  async (tx) => {
    const tasks = (await readTasks(tx, held)).tasksOf(target)
    const placed = findMove(tasks, id, direction)
    if (placed.length === 0) return null
    await savePositions(tx, placed)
    const from = tasks.findIndex((task) => task.id === id) + 1
    const rank = direction === "up" ? from - 1 : from + 1
    return { rank, total: tasks.length }
  }

/** Gives a task to a class, after its other tasks. False when it cannot. */
export const attachTask =
  (id: string, target: TaskTarget, held?: EventCache): WorkspaceWork<boolean> =>
  async (tx) => {
    if (!(await tx.get("tasks", id))) return false
    const place = await findPlace(tx, id, target, held)
    if (!place) return false
    const { owner, position, moved } = place
    await savePositions(tx, moved)
    await tx.set("tasks", id, { owner, position })
    return true
  }

/** Removes a task. False when it no longer exists. */
export const removeTask =
  (id: string): WorkspaceWork<boolean> =>
  async (tx) => {
    if (!(await tx.get("tasks", id))) return false
    await tx.remove("tasks", id)
    return true
  }
