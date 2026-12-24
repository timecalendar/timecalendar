import { placeAfter } from "@timecalendar/client-core/tasks"

import {
  checklistItems,
  type DeviceWrite,
  personalEvents,
  sql,
  type Transaction,
  writeDeviceData,
} from "@/db"

import { trimmedChecklistEventUid } from "./owner-uid"
import { copyPresentClass, loadTimetable } from "./timetable"

/** A task written whole, with the place and the dates it had. */
export interface ImportedTask {
  uuid: string
  /** The class or event it is on. */
  eventUid: string
  text: string
  done: boolean
  /** Its place among those of the same class or event. */
  order: number
  createdAt: string | null
  updatedAt: string | null
  deletedAt?: string | null
}

/** The position of each task, in the order the old app showed. */
function placeAll(
  tx: Transaction,
  tasks: readonly ImportedTask[],
): Map<string, string> {
  const lists = new Map<string, ImportedTask[]>()
  for (const task of tasks) {
    const id = task.eventUid.trim()
    const list = lists.get(id)
    if (list) list.push(task)
    else lists.set(id, [task])
  }
  const last = new Map(
    tx
      .select({
        id: trimmedChecklistEventUid(),
        position: sql<string | null>`max(${checklistItems.position})`,
      })
      .from(checklistItems)
      .groupBy(trimmedChecklistEventUid())
      .all()
      .map(({ id, position }) => [id, position]),
  )
  const positions = new Map<string, string>()
  for (const [id, list] of lists) {
    // None fits after a damaged position: the next start of the app places them all.
    const free = placeAfter(last.get(id) ?? "", list.length) ?? []
    list
      .sort((a, b) => a.order - b.order || (a.uuid < b.uuid ? -1 : 1))
      .forEach(({ uuid }, index) => {
        const position = free[index]
        if (position) positions.set(uuid, position)
      })
  }
  return positions
}

/**
 * Writes tasks that nobody typed on this phone: those of the old app, and the demo
 * data. The classes of the old app arrive later, with the first refresh: until then
 * a task waits with their id and no owner (`saveTaskOwners`), and shows on an event of
 * the student that has this id. They come after the tasks already there.
 */
export function importTasks(
  tx: Transaction,
  tasks: readonly ImportedTask[],
): void {
  if (tasks.length === 0) return
  const events = new Set(
    tx
      .select({ uid: personalEvents.uid })
      .from(personalEvents)
      .all()
      .map(({ uid }) => uid.trim()),
  )
  const timetable = loadTimetable(tx)
  const positions = placeAll(tx, tasks)
  const writes = tasks.map(
    ({
      uuid,
      eventUid,
      text,
      done,
      createdAt,
      updatedAt,
      deletedAt,
    }): DeviceWrite => {
      const id = eventUid.trim()
      const copy = copyPresentClass(timetable, id)
      const owner = copy
        ? { class: copy }
        : events.has(id)
          ? { personalEvent: id }
          : { classId: id }
      const position = positions.get(uuid)
      return {
        do: "create",
        kind: "task",
        record: uuid,
        fields: { owner, text, done, ...(position && { position }) },
        details: {
          createdAt,
          updatedAt,
          ...(deletedAt !== undefined && { deletedAt }),
          ...(!copy && { owner: null }),
        },
      }
    },
  )
  writeDeviceData(writes, { tx })
}
