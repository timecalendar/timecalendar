import {
  compareTasks,
  placeAfter,
  type PlacedTask,
} from "@timecalendar/client-core/tasks"

import {
  checklistItems,
  db,
  placeLearned,
  setTaskOrder,
  sql,
  type StudentEdit,
  type Transaction,
  writeDeviceData,
  writeStudentEdits,
} from "@/db"
import { recordUnknownError } from "@/firebase"

import { trimmedChecklistEventUid } from "./owner-uid"
import { loadTasks, type Task } from "./tasks"

// The screens order the tasks by position, as an account does. A task of an older
// version has none, or one that this version does not follow: it orders with the
// integer `order`. So its tasks take positions in the order that it showed.

const isInOrder = (tasks: readonly PlacedTask[]): boolean =>
  tasks.every(
    (task, index) => index === 0 || compareTasks(tasks[index - 1]!, task) < 0,
  )

/**
 * Those without a class show together, and those with the same date by `order`. After
 * the update `order` only counts inside the list of one former class.
 */
function groupLost(tasks: readonly Task[], isDone: boolean): Task[][] {
  const groups = new Map<string, Task[]>()
  for (const task of tasks) {
    if (task.place !== "notFound") continue
    const list = isDone ? task.item.eventUid : ""
    const key = `${task.savedClass?.start ?? ""}\n${list}`
    const group = groups.get(key)
    if (group) group.push(task)
    else groups.set(key, [task])
  }
  return [...groups.values()]
}

// Kept in the file of the database, with the positions: a phone that takes the update
// again after an older version still knows that it did this once.
const DONE = 1

// `all`, here and below: with `get` the statement stays open on a phone, and SQLite then
// refuses to write its file again (`rebuildDatabaseFile`).
const wasDone = (tx: Transaction): boolean =>
  tx.all<{ user_version: number }>(sql`pragma user_version`)[0]!.user_version >=
  DONE

/** Gives positions to each list that does not have them in the order it was seen. */
function placeEveryList(tx: Transaction): void {
  const { tasks, byEvent } = loadTasks(tx, "integer")
  const lists = [...byEvent.values(), ...groupLost(tasks, wasDone(tx))]
  const edits = lists.flatMap((list) => {
    const placed = list.flatMap(({ item, position }) =>
      position === null ? [] : [{ id: item.uuid, position }],
    )
    if (placed.length === list.length && isInOrder(placed)) return []
    const positions = placeAfter("", list.length)!
    return list.map(({ item }, index): StudentEdit => ({
      do: "change",
      kind: "task",
      record: item.uuid,
      fields: { position: positions[index]! },
      isRepair: true,
    }))
  })
  writeStudentEdits(edits, { tx })
  // Tasks of one id can show in two lists. `order` has one for each id, and has to
  // agree with the positions, or `hasOlderOrder` finds them at every start.
  writeDeviceData([{ do: "numberTasks" }], { tx })
  tx.run(sql.raw(`pragma user_version = ${DONE}`))
}

/** Did an older version write since: a task without position, or another `order`? */
const hasOlderOrder = (tx: Transaction): boolean =>
  tx.all(sql`
    select 1 as found from (
      select ${checklistItems.position} as position, ${checklistItems.uuid} as uuid,
        lag(${checklistItems.position}) over list as last_position,
        lag(${checklistItems.uuid}) over list as last_uuid
      from ${checklistItems}
      window list as (
        partition by ${trimmedChecklistEventUid()}
        order by ${checklistItems.order}, ${checklistItems.uuid}
      )
    )
    where position is null or (last_position, last_uuid) > (position, uuid)
    limit 1
  `).length > 0

/** For an edit that found a task without a position, in the transaction of that edit. */
export function placeOlderLists(tx: Transaction): void {
  if (!wasDone(tx) || hasOlderOrder(tx)) placeEveryList(tx)
}

/**
 * All the lists once, at the update. After that the positions decide, and `order`
 * follows them: only an older version, when the student went back to it, can make the
 * two disagree. A throw means that nothing was saved.
 */
export function saveTaskPositions(): void {
  try {
    db.transaction((tx) => {
      placeLearned(tx)
      placeOlderLists(tx)
    })
    setTaskOrder("position")
  } catch (error) {
    setTaskOrder("integer")
    throw error
  }
}

/**
 * At the start of the app, before the first screen. A failure does not stop the app:
 * the screens keep the order of the version before, and the next edit that can number
 * a list, or the next start, does it again.
 */
export function saveTaskPositionsAtStart(): void {
  try {
    saveTaskPositions()
  } catch (error) {
    recordUnknownError(error, "event-checklists/save-positions")
  }
}
