import {
  compareTasks,
  placeAfter,
  type PlacedTask,
  placeTask,
} from "@timecalendar/client-core/tasks"

import {
  checklistItems,
  db,
  eq,
  newId,
  personalEvents,
  placeLearned,
  type RecordFields,
  type StudentEdit,
  type Transaction,
  trimmedId,
  writeStudentEdits,
} from "@/db"
import {
  type DateOfTasks,
  dateOfTasks,
  type DateToHold,
  EventChangedError,
  holdDate,
  isOnlyDate,
  refuseManyDates,
  refuseOtherDate,
  type SayMoved,
  tellAfter,
} from "@/features/personal-events/data"

import { isAsShown, type PickedClass } from "./picked-class"
import { loadTasks, type Task } from "./tasks"
import { copyPresentClass, loadTimetable } from "./timetable"
import type { ChecklistItem } from "./types"

// Every edit of a task by the student, through the one function that writes them. A
// throw means that nothing was saved.

/** What takes an edit back. It goes to `undoTaskEdit` whole. */
export type TaskUndo = readonly StudentEdit[]

/**
 * The id of a class on its page, a class picked in a list, or a date of an event of the
 * student: these two as the screen shows them.
 */
export type TaskTarget = string | PickedClass | DateToHold

/**
 * One transaction reads the lists, looks at the event and writes. What an account sent to
 * an older version takes its place first: an event can wait for its rule since the update.
 * The open screens hear of the event that a date gets for its first task.
 */
function editLists<T>(edit: (tx: Transaction, say: SayMoved) => T): T {
  return tellAfter((say) =>
    db.transaction((tx) => {
      placeLearned(tx)
      return edit(tx, say)
    }),
  )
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
 * These tasks of one list, in the order the student sees. Those that an account sent
 * without a position are the last ones: they take one after the others, which only move
 * when there is no room.
 */
function placeList(tx: Transaction, tasks: readonly Task[]): PlacedTask[] {
  const placed = tasks.filter(({ position }) => position !== null)
  const missing = tasks.length - placed.length
  const last = placed.at(-1)?.position ?? ""
  const added = missing === 0 ? [] : placeAfter(last, missing)
  const positions = added
    ? [...placed.map(({ position }) => position!), ...added]
    : placeAfter("", tasks.length)!
  const list = tasks.map(({ item }, index) => ({
    id: item.uuid,
    position: positions[index]!,
  }))
  const changed = list.filter((task, i) => task.position !== tasks[i]!.position)
  if (changed.length > 0) writeStudentEdits(changed.map(makeRoom), { tx })
  return list
}

/** The tasks of a class or an event. */
const readList = (tx: Transaction, eventUid: string): PlacedTask[] =>
  placeList(tx, loadTasks(tx).byEvent.get(eventUid) ?? [])

/**
 * Before a task leaves its list: an undo puts it back at its position, so it needs one.
 * Those that were not found have one list. Gives the date that shows it.
 */
function leaveList(tx: Transaction, uuid: string): DateOfTasks | null {
  const { tasks, byEvent } = loadTasks(tx)
  const task = tasks.find(({ item }) => item.uuid === uuid)
  if (!task) return null
  const { place, position, item } = task
  if (position === null)
    placeList(
      tx,
      place === "notFound"
        ? tasks.filter((other) => other.place === "notFound")
        : (byEvent.get(item.eventUid) ?? []),
    )
  // Null for a task that was on a class, or on nothing: it can go back there.
  return place === "personalEvent" ? dateOfTasks(tx, item.eventUid) : null
}

/**
 * The position of a task at this place of `list`, and the edits of its neighbours when
 * nothing fits there.
 */
function placeAt(list: readonly PlacedTask[], uuid: string, index: number) {
  let position = ""
  const neighbours: StudentEdit[] = []
  for (const task of placeTask(list, uuid, index))
    if (task.id === uuid) position = task.position
    else neighbours.push(makeRoom(task))
  return { position, neighbours }
}

const placeLast = (list: readonly PlacedTask[], uuid: string) =>
  placeAt(list, uuid, list.length)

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

/** The date of the student that showed a task, before the edit that this takes back. */
const dateBefore = new WeakMap<TaskUndo, DateOfTasks>()

function keepDateBefore(undo: TaskUndo, date: DateOfTasks | null): TaskUndo {
  if (date) dateBefore.set(undo, date)
  return undo
}

/** The tasks that were made again, by the id that a screen can still have. */
const madeAgain = new Map<string, string>()

const idNow = (uuid: string): string => madeAgain.get(uuid) ?? uuid

interface TaskOwner {
  uid: string
  owner: RecordFields["task"]["owner"]
}

// A write reads the timetable of its transaction: the one that is kept waits for SQLite to
// tell of a change, which can come later.
function findClassOwner(
  tx: Transaction,
  uid: string,
  timetable = loadTimetable(tx),
): TaskOwner | null {
  const copy = copyPresentClass(timetable, uid)
  return copy && { uid, owner: { class: copy } }
}

/** An event that shows once. Its id says which date the task is on. */
function findEventOwner(tx: Transaction, uid: string): TaskOwner | null {
  if (!hasEvent(tx, uid)) return null
  refuseManyDates(tx, uid)
  return { uid, owner: { personalEvent: uid } }
}

/**
 * The class that was picked in a list, when it is still as the sheet shows it. No other one
 * is looked for: here are also those that the student hid. The sheet finds it again.
 */
function findPickedClassOwner(tx: Transaction, picked: PickedClass): TaskOwner {
  const timetable = loadTimetable(tx)
  const now = timetable.classes.get(picked.uid)
  const owner =
    now && isAsShown(picked, now) && findClassOwner(tx, picked.uid, timetable)
  if (!owner) throw new EventChangedError()
  return owner
}

/** What has a task that the student puts on this class or date. */
function findOwner(
  tx: Transaction,
  target: TaskTarget,
  say: SayMoved,
): TaskOwner {
  if (typeof target !== "string") {
    if (!("zone" in target)) return findPickedClassOwner(tx, target)
    // Never a class that has the same id since: the student saw the event.
    const uid = holdDate(tx, target, say)
    return { uid, owner: { personalEvent: uid } }
  }
  const eventUid = target.trim()
  return (
    // When both have the id, the page of this id shows the class (`useEventDetails`).
    findClassOwner(tx, eventUid) ??
    findEventOwner(tx, eventUid) ?? {
      uid: eventUid,
      // A refresh took the class away while its screen was open: the task is kept, and
      // shows with those that have no class.
      owner: { classId: eventUid },
    }
  )
}

/** Adds a task after those of its class or event, and gives its id. */
export function addTask(target: TaskTarget, text: string): string {
  const uuid = newId()
  editLists((tx, say) => {
    const { uid, owner } = findOwner(tx, target, say)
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
  let before: DateOfTasks | null = null
  const undo = editLists((tx, say) => {
    // Removed since: no date becomes an event for it, and its text stays in its field.
    if (!hasTask(tx, uuid)) throw new EventChangedError()
    before = leaveList(tx, uuid)
    const { uid, owner } = findOwner(tx, target, say)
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
  return keepDateBefore(undo, before)
}

const change = (uuid: string, fields: { text: string } | { done: boolean }) =>
  writeStudentEdits([{ do: "change", kind: "task", record: uuid, fields }])

export const setTaskDone = (uuid: string, done: boolean): TaskUndo =>
  change(idNow(uuid), { done }).undo

/** A task as a screen shows it, and where. */
export interface ShownTask {
  item: ChecklistItem
  target: TaskTarget
}

/**
 * Changes the text of a task. One that another device removed while the student typed is
 * made again under a new id, on its own class, or on its own event when that one shows the
 * date of the screen alone. Throws when neither is there: the text then stays in its field.
 */
export function setTaskText(
  uuid: string,
  text: string,
  shown?: ShownTask,
): TaskUndo {
  const { records, undo } = change(idNow(uuid), { text })
  if (records[0]?.outcome !== "missing") return undo
  if (!shown) throw new EventChangedError()
  return makeTaskAgain(shown, text)
}

/**
 * The same for a date that shows no more: only a task that is still there is changed. False
 * when it is not, and the text is saved nowhere.
 */
export const setTextOfTaskLeft = (uuid: string, text: string): boolean =>
  change(idNow(uuid), { text }).records[0]?.outcome !== "missing"

function makeTaskAgain({ item, target }: ShownTask, text: string): TaskUndo {
  const uuid = newId()
  const undo = editLists((tx) => {
    const found =
      typeof target === "string" || !("zone" in target)
        ? findClassOwner(tx, item.eventUid)
        : isOnlyDate(tx, item.eventUid, target)
          ? findEventOwner(tx, item.eventUid)
          : null
    if (!found) throw new EventChangedError()
    const list = readList(tx, found.uid)
    const at = Math.min(Math.max(item.order - 1, 0), list.length)
    const { position, neighbours } = placeAt(list, uuid, at)
    return writeStudentEdits(
      [
        ...neighbours,
        {
          do: "create",
          kind: "task",
          record: uuid,
          fields: { owner: found.owner, text, position, done: item.isChecked },
        },
      ],
      { tx },
    ).undo
  })
  madeAgain.set(item.uuid, uuid)
  return undo
}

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
    const edits = planOrder(readList(tx, event.trim()), order.map(idNow))
    if (edits.length > 0) writeStudentEdits(edits, { tx })
  })
}

export function removeTask(shown: string): TaskUndo {
  const uuid = idNow(shown)
  let before: DateOfTasks | null = null
  const undo = editLists((tx) => {
    before = leaveList(tx, uuid)
    return writeStudentEdits([{ do: "delete", kind: "task", record: uuid }], {
      tx,
    }).undo
  })
  return keepDateBefore(undo, before)
}

/**
 * Takes an edit back, unless the date that showed the task shows no more: an event takes
 * its tasks with it when it is deleted, and none comes back without it, or elsewhere.
 * `zone` is the one of the student.
 */
export function undoTaskEdit(undo: TaskUndo, zone: string): void {
  writeStudentEdits(undo, {
    check: (tx) => {
      placeLearned(tx)
      const before = dateBefore.get(undo)
      if (before) refuseOtherDate(tx, before, zone)
    },
  })
}
