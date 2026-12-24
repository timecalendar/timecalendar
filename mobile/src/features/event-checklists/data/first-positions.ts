import { compareTasks, placeAfter } from "@timecalendar/client-core/tasks"

import {
  checklistItems,
  db,
  sql,
  type StudentEdit,
  type Transaction,
  writeStudentEdits,
} from "@/db"
import { recordUnknownError } from "@/firebase"

import { trimmedChecklistEventUid } from "./owner-uid"
import { loadTasks, type Task } from "./tasks"

// The screens order the tasks by position, as an account does. A task of an older
// version has none, or one that this version does not follow: it orders with the
// integer `order`. So its tasks take positions in the order that it showed.

interface Placed {
  uuid: string
  list: string
  order: number
  position: string | null
  updatedAt: string | null
}

type Compare = (a: Placed, b: Placed) => number

const compareText = (a: string, b: string): number =>
  a < b ? -1 : a > b ? 1 : 0

const byOrder: Compare = (a, b) =>
  a.order - b.order || compareText(a.uuid, b.uuid)

/**
 * The list of a class or an event as the version before sorted it: by `order`, except
 * a class that the school made again. Its tasks come from several lists, and each one
 * has an `order` of its own.
 */
function orderSeen(tasks: readonly Placed[]): Placed[] {
  const isOneList = new Set(tasks.map(({ list }) => list)).size === 1
  return [...tasks].sort((a, b) =>
    isOneList
      ? byOrder(a, b)
      : Number(a.position === null) - Number(b.position === null) ||
        compareText(a.position ?? "", b.position ?? "") ||
        byOrder(a, b),
  )
}

const isInOrder = (tasks: readonly Placed[]): boolean =>
  tasks.every(({ uuid, position }, index) => {
    if (position === null) return false
    const last = tasks[index - 1]
    return (
      !last ||
      compareTasks(
        { id: last.uuid, position: last.position! },
        { id: uuid, position },
      ) < 0
    )
  })

/**
 * Those without a class show together, and those with the same date by `order`. After
 * the update `order` only counts inside the list of one former class.
 */
function groupLost(
  tasks: readonly Task[],
  rows: ReadonlyMap<string, Placed>,
  isDone: boolean,
): Task[][] {
  const groups = new Map<string, Task[]>()
  for (const task of tasks) {
    if (task.place !== "notFound") continue
    const list = isDone ? rows.get(task.item.uuid)!.list : ""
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

const wasDone = (tx: Transaction): boolean =>
  tx.get<{ user_version: number }>(sql`pragma user_version`).user_version >=
  DONE

/** Gives positions to each list that does not have them in the order it was seen. */
export function saveTaskPositions(tx: Transaction): void {
  const rows = new Map(
    tx
      .select({
        uuid: checklistItems.uuid,
        list: trimmedChecklistEventUid(),
        order: checklistItems.order,
        position: checklistItems.position,
        updatedAt: checklistItems.updatedAt,
      })
      .from(checklistItems)
      .all()
      .map((row): [string, Placed] => [row.uuid, row]),
  )
  const rowsOf = (tasks: readonly Task[]) =>
    tasks.map(({ item }) => rows.get(item.uuid)!)
  const { tasks, byEvent } = loadTasks(tx)
  const lists = [
    ...[...byEvent.values()].map((own) => orderSeen(rowsOf(own))),
    ...groupLost(tasks, rows, wasDone(tx)).map((lost) =>
      rowsOf(lost).sort(
        (a, b) => a.order - b.order || a.uuid.localeCompare(b.uuid),
      ),
    ),
  ]
  const edits = lists.flatMap((list) => {
    if (isInOrder(list)) return []
    const positions = placeAfter("", list.length)!
    return list.map(({ uuid, updatedAt }, index): StudentEdit => ({
      do: "change",
      kind: "task",
      record: uuid,
      fields: { position: positions[index]! },
      // The student changed nothing.
      details: { updatedAt },
      isRepair: true,
    }))
  })
  if (edits.length > 0) writeStudentEdits(edits, { tx })
  tx.run(sql.raw(`pragma user_version = ${DONE}`))
}

/** Did an older version write since: a task without position, or another `order`? */
const hasOlderOrder = (tx: Transaction): boolean =>
  tx.get(sql`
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
  `) != null

/**
 * At the start of the app, before the first screen. All the lists once, at the update.
 * After that the positions decide, and `order` follows them: only an older version,
 * when the student went back to it, can make the two disagree.
 *
 * A failure does not stop the app, and the next start does it again.
 */
export function saveTaskPositionsAtStart(): void {
  try {
    db.transaction((tx) => {
      if (!wasDone(tx) || hasOlderOrder(tx)) saveTaskPositions(tx)
    })
  } catch (error) {
    recordUnknownError(error, "event-checklists/save-positions")
  }
}
