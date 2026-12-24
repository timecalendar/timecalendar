import {
  db,
  eq,
  ID_PADDING,
  newId,
  personalEvents,
  type RecordFields,
  sql,
  type StudentEdit,
  writeStudentEdits,
} from "@/db"

import { planLast, planOrder, type Positioned } from "./task-positions"
import { loadTasks } from "./tasks"
import { copyPresentClass, readTimetable } from "./timetable"

// Every edit of a task by the student, through the one function that writes them. A
// throw means that nothing was saved.

/** What takes an edit back. It goes to `undoTaskEdit` whole. */
export type TaskUndo = readonly StudentEdit[]

/** The tasks of a class or an event, in the order the student sees. */
const readList = (eventUid: string): Positioned[] =>
  (loadTasks().byEvent.get(eventUid) ?? []).map(({ item, position }) => ({
    uuid: item.uuid,
    position,
  }))

const place = (
  { uuid, position }: Positioned,
  isRepair?: true,
): StudentEdit => ({
  do: "change",
  kind: "task",
  record: uuid,
  fields: { position: position! },
  isRepair,
})

/**
 * The owner of a task that the student puts on this class or event. When both have
 * the id, the page of this id shows the class (`useEventDetails`).
 */
function ownerOf(eventUid: string): RecordFields["task"]["owner"] {
  const copy = copyPresentClass(readTimetable(), eventUid)
  if (copy) return { class: copy }
  const event = db
    .select({ uid: personalEvents.uid })
    .from(personalEvents)
    .where(eq(sql`trim(${personalEvents.uid}, ${ID_PADDING})`, eventUid))
    .get()
  // A refresh took the class away while its screen was open: the task is kept, and
  // shows with those that have no class.
  return event ? { personalEvent: eventUid } : { classId: eventUid }
}

/** Adds a task after those of its class or event, and gives its id. */
export function addTask(event: string, text: string): string {
  const eventUid = event.trim()
  const { repairs, position } = planLast(readList(eventUid))
  const { records } = writeStudentEdits([
    ...repairs.map((task) => place(task, true)),
    {
      do: "create",
      kind: "task",
      record: newId(),
      fields: { owner: ownerOf(eventUid), text, position },
    },
  ])
  return records.at(-1)!.record
}

/**
 * Puts a task on another class or event, after the tasks already there, with a new
 * `text` when the student changed it too: one edit, taken back at once.
 */
export function attachTask(
  uuid: string,
  event: string,
  text?: string,
): TaskUndo {
  const eventUid = event.trim()
  const list = readList(eventUid).filter((task) => task.uuid !== uuid)
  const { repairs, position } = planLast(list)
  return writeStudentEdits([
    ...repairs.map((task) => place(task, true)),
    {
      do: "change",
      kind: "task",
      record: uuid,
      fields: {
        owner: ownerOf(eventUid),
        position,
        ...(text === undefined ? {} : { text }),
      },
    },
  ]).undo
}

const change = (
  uuid: string,
  fields: { text: string } | { done: boolean },
): TaskUndo =>
  writeStudentEdits([{ do: "change", kind: "task", record: uuid, fields }]).undo

export const setTaskText = (uuid: string, text: string): TaskUndo =>
  change(uuid, { text })

export const setTaskDone = (uuid: string, done: boolean): TaskUndo =>
  change(uuid, { done })

/**
 * Puts the tasks of a class or event in this order. Those it does not name come
 * after, and only the tasks that moved are written.
 */
export function reorderTasks(event: string, order: readonly string[]): void {
  const list = readList(event.trim())
  const present = new Set(list.map(({ uuid }) => uuid))
  const named = new Set(order)
  const { repairs, moves } = planOrder(list, [
    ...[...named].filter((uuid) => present.has(uuid)),
    ...[...present].filter((uuid) => !named.has(uuid)),
  ])
  if (moves.length === 0) return
  writeStudentEdits([
    ...repairs.map((task) => place(task, true)),
    ...moves.map((task) => place(task)),
  ])
}

export const removeTask = (uuid: string): TaskUndo =>
  writeStudentEdits([{ do: "delete", kind: "task", record: uuid }]).undo

export function undoTaskEdit(undo: TaskUndo): void {
  writeStudentEdits(undo)
}
