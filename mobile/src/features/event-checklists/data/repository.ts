import {
  compareTasks,
  type PlacedTask,
  placeTask,
} from "@timecalendar/client-core/tasks"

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

import { saveTaskPositions } from "./first-positions"
import { loadTasks } from "./tasks"
import { copyPresentClass, readTimetable } from "./timetable"

// Every edit of a task by the student, through the one function that writes them. A
// throw means that nothing was saved.

/** What takes an edit back. It goes to `undoTaskEdit` whole. */
export type TaskUndo = readonly StudentEdit[]

/** The tasks of a class or an event, in the order the student sees. */
function readList(eventUid: string): PlacedTask[] {
  const read = () => loadTasks().byEvent.get(eventUid) ?? []
  let tasks = read()
  // The start of the app could not give them, for example without room to write.
  if (tasks.some(({ position }) => position === null)) {
    db.transaction(saveTaskPositions)
    tasks = read()
  }
  return tasks.map(({ item, position }) => ({
    id: item.uuid,
    position: position!,
  }))
}

const place = ({ id, position }: PlacedTask): StudentEdit => ({
  do: "change",
  kind: "task",
  record: id,
  fields: { position },
})

/**
 * The position of a task after those of `list`, and the edits of its neighbours when
 * nothing fits after them.
 */
function placeLast(list: readonly PlacedTask[], uuid: string) {
  let position = ""
  const neighbours: StudentEdit[] = []
  for (const task of placeTask(list, uuid, list.length))
    if (task.id === uuid) position = task.position
    else neighbours.push(place(task))
  return { position, neighbours }
}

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
  const uuid = newId()
  const { position, neighbours } = placeLast(readList(eventUid), uuid)
  writeStudentEdits([
    ...neighbours,
    {
      do: "create",
      kind: "task",
      record: uuid,
      fields: { owner: ownerOf(eventUid), text, position },
    },
  ])
  return uuid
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
  const list = readList(eventUid).filter(({ id }) => id !== uuid)
  const { position, neighbours } = placeLast(list, uuid)
  return writeStudentEdits([
    ...neighbours,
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
  let list = readList(event.trim())
  const present = new Set(list.map(({ id }) => id))
  const target = [
    ...new Set([...order.filter((id) => present.has(id)), ...present]),
  ]
  const positions = new Map<string, string>()
  const move = (uuid: string, index: number) => {
    for (const { id, position } of placeTask(list, uuid, index))
      positions.set(id, position)
    list = list
      .map((task) => ({
        ...task,
        position: positions.get(task.id) ?? task.position,
      }))
      .sort(compareTasks)
  }
  for (const [index, uuid] of target.entries()) {
    const here = list[index]!.id
    if (here === uuid) continue
    // When the next one is right, the student moved this one down.
    if (list[index + 1]?.id === uuid) move(here, target.indexOf(here))
    else move(uuid, index)
  }
  if (positions.size === 0) return
  writeStudentEdits(
    [...positions].map(([id, position]) => place({ id, position })),
  )
}

export const removeTask = (uuid: string): TaskUndo =>
  writeStudentEdits([{ do: "delete", kind: "task", record: uuid }]).undo

export function undoTaskEdit(undo: TaskUndo): void {
  writeStudentEdits(undo)
}
