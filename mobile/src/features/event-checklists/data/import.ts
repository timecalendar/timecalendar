import {
  type DeviceWrite,
  personalEvents,
  type Transaction,
  writeDeviceData,
} from "@/db"

import { copyPresentClass, loadTimetable } from "./timetable"

/** A task written whole, with the place and the dates it had. */
export interface ImportedTask {
  uuid: string
  /** The class or event it is on. */
  eventUid: string
  text: string
  done: boolean
  order: number
  createdAt: string | null
  updatedAt: string | null
  deletedAt?: string | null
}

/**
 * Writes tasks that nobody typed on this phone: those of the old app, and the demo
 * data. The classes of the old app arrive later, with the first refresh: until then
 * a task waits with their id and no owner (`saveTaskOwners`), and shows on an event of
 * the student that has this id. Give all the tasks to one call, or their order is lost.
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
  const writes = tasks.map(
    ({ uuid, eventUid, text, done, ...details }): DeviceWrite => {
      const id = eventUid.trim()
      const copy = copyPresentClass(timetable, id)
      const owner = copy
        ? { class: copy }
        : events.has(id)
          ? { personalEvent: id }
          : { classId: id }
      return {
        do: "create",
        kind: "task",
        record: uuid,
        fields: { owner, text, done },
        details: { ...details, ...(!copy && { owner: null }) },
      }
    },
  )
  writeDeviceData(writes, { tx })
}
