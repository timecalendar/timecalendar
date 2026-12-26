import {
  compareTasks,
  type PlacedTask,
  placeTask,
} from "@timecalendar/client-core/tasks"

import {
  checklistItems,
  db,
  eq,
  getTaskOrder,
  newId,
  personalEvents,
  placeLearned,
  type EditOptions,
  type RecordFields,
  type StudentEdit,
  type Transaction,
  trimmedId,
  writeStudentEdits,
} from "@/db"
import {
  type DateToHold,
  EventChangedError,
  holdDate,
  refuseManyDates,
} from "@/features/personal-events/data"

import {
  placeOlderLists,
  saveTaskPositions,
  saveTaskPositionsAtStart,
} from "./first-positions"
import { loadTasks, readTasks } from "./tasks"
import { copyPresentClass, readTimetable } from "./timetable"

// Every edit of a task by the student, through the one function that writes them. A
// throw means that nothing was saved.

/** What takes an edit back. It goes to `undoTaskEdit` whole. */
export type TaskUndo = readonly StudentEdit[]

/** The id of a class, or a date of an event of the student as the screen shows it. */
export type TaskTarget = string | DateToHold

/**
 * One transaction reads the lists, looks at the event and writes. What an account sent to
 * an older version takes its place first: an event can wait for its rule since the update.
 */
function editLists<T>(edit: (tx: Transaction) => T): T {
  // The start of the app could not give them, for example without room to write.
  if (getTaskOrder() !== "position") saveTaskPositions()
  return db.transaction((tx) => {
    placeLearned(tx)
    return edit(tx)
  })
}

/** The tasks of a class or an event, in the order the student sees. */
function readList(tx: Transaction, eventUid: string): PlacedTask[] {
  const read = () => loadTasks(tx).byEvent.get(eventUid) ?? []
  let tasks = read()
  if (tasks.some(({ position }) => position === null)) {
    placeOlderLists(tx)
    tasks = read()
  }
  return tasks.map(({ item, position }) => ({
    id: item.uuid,
    position: position!,
  }))
}

/** An edit that numbers a list again: not over an order that is not saved yet. */
function writeOrdered(
  edits: readonly StudentEdit[],
  options?: Pick<EditOptions, "check">,
): TaskUndo {
  // When it fails again the edit still goes: the tasks that stay keep their order.
  if (getTaskOrder() !== "position") saveTaskPositionsAtStart()
  return writeStudentEdits(edits, options).undo
}

const place = ({ id, position }: PlacedTask) =>
  ({
    do: "change",
    kind: "task",
    record: id,
    fields: { position },
  }) satisfies StudentEdit

/** A task that only makes room: the student did not move it. */
const makeRoom = (task: PlacedTask): StudentEdit => ({
  ...place(task),
  isRepair: true,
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
    else neighbours.push(makeRoom(task))
  return { position, neighbours }
}

const hasEvent = (tx: Transaction, eventUid: string): boolean =>
  tx
    .select({ uid: personalEvents.uid })
    .from(personalEvents)
    .where(eq(trimmedId(personalEvents.uid), eventUid))
    .get() !== undefined

const hasTask = (tx: Transaction, uuid: string): boolean =>
  tx
    .select({ uuid: checklistItems.uuid })
    .from(checklistItems)
    .where(eq(checklistItems.uuid, uuid))
    .get() !== undefined

/** What takes back an edit of a task that was on no class or event: it goes back there. */
const aloneBefore = new WeakSet<TaskUndo>()

const isAlone = (uuid: string): boolean =>
  readTasks().tasks.some(
    ({ item, place }) => item.uuid === uuid && place === "notFound",
  )

interface TaskOwner {
  uid: string
  owner: RecordFields["task"]["owner"]
}

/**
 * What has a task that the student puts on this class or date. When both have the id,
 * the page of this id shows the class (`useEventDetails`).
 */
function findOwner(tx: Transaction, target: TaskTarget): TaskOwner {
  const eventUid = (typeof target === "string" ? target : target.uid).trim()
  const copy = copyPresentClass(readTimetable(), eventUid)
  if (copy) return { uid: eventUid, owner: { class: copy } }
  if (typeof target !== "string") {
    const uid = holdDate(tx, target)
    return { uid, owner: { personalEvent: uid } }
  }
  // A refresh took the class away while its screen was open: the task is kept, and
  // shows with those that have no class.
  if (!hasEvent(tx, eventUid))
    return { uid: eventUid, owner: { classId: eventUid } }
  refuseManyDates(tx, eventUid)
  return { uid: eventUid, owner: { personalEvent: eventUid } }
}

/** Adds a task after those of its class or event, and gives its id. */
export function addTask(target: TaskTarget, text: string): string {
  const uuid = newId()
  editLists((tx) => {
    const { uid, owner } = findOwner(tx, target)
    const { position, neighbours } = placeLast(readList(tx, uid), uuid)
    writeStudentEdits(
      [
        ...neighbours,
        {
          do: "create",
          kind: "task",
          record: uuid,
          fields: { owner, text, position },
        },
      ],
      { tx },
    )
  })
  return uuid
}

/**
 * Puts a task on another class or event, after the tasks already there, with a new
 * `text` when the student changed it too: one edit, taken back at once.
 */
export function attachTask(
  uuid: string,
  target: TaskTarget,
  text?: string,
): TaskUndo {
  const wasAlone = isAlone(uuid)
  const undo = editLists((tx) => {
    // Removed since: no date becomes an event for it.
    if (!hasTask(tx, uuid)) return []
    const { uid, owner } = findOwner(tx, target)
    const list = readList(tx, uid).filter(({ id }) => id !== uuid)
    const { position, neighbours } = placeLast(list, uuid)
    return writeStudentEdits(
      [
        ...neighbours,
        {
          do: "change",
          kind: "task",
          record: uuid,
          fields: {
            owner,
            position,
            ...(text === undefined ? {} : { text }),
          },
        },
      ],
      { tx },
    ).undo
  })
  if (wasAlone) aloneBefore.add(undo)
  return undo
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

/** The edits that put `tasks` in this order. */
function planOrder(
  tasks: readonly PlacedTask[],
  order: readonly string[],
): StudentEdit[] {
  let list = [...tasks]
  const present = new Set(list.map(({ id }) => id))
  const target = [
    ...new Set([...order.filter((id) => present.has(id)), ...present]),
  ]
  const positions = new Map<string, string>()
  const moved = new Set<string>()
  const move = (uuid: string, index: number) => {
    moved.add(uuid)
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
  return [...positions].map(([id, position]) =>
    moved.has(id) ? place({ id, position }) : makeRoom({ id, position }),
  )
}

/**
 * Puts the tasks of a class or event in this order. Those it does not name come
 * after. Only the tasks that moved are written, and those that make room for them.
 */
export function reorderTasks(event: string, order: readonly string[]): void {
  editLists((tx) => {
    const edits = planOrder(readList(tx, event.trim()), order)
    if (edits.length > 0) writeStudentEdits(edits, { tx })
  })
}

export function removeTask(uuid: string): TaskUndo {
  const wasAlone = isAlone(uuid)
  const undo = writeOrdered([{ do: "delete", kind: "task", record: uuid }])
  if (wasAlone) aloneBefore.add(undo)
  return undo
}

/** An event took its tasks with it when it was deleted: none comes back without it. */
function refuseGoneEvents(tx: Transaction, undo: TaskUndo): void {
  for (const edit of undo) {
    if (edit.kind !== "task" || edit.do === "delete") continue
    const { owner } = edit.fields
    if (!owner || !("personalEvent" in owner)) continue
    if (!hasEvent(tx, owner.personalEvent.trim())) throw new EventChangedError()
  }
}

/** Takes an edit back, unless the event of the task is gone since. */
export function undoTaskEdit(undo: TaskUndo): void {
  writeOrdered(undo, {
    check: (tx) => {
      if (!aloneBefore.has(undo)) refuseGoneEvents(tx, undo)
    },
  })
}
