import {
  type DeviceWrite,
  personalEvents,
  type RecordFields,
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
  createdAt?: string | null | undefined
  updatedAt?: string | null | undefined
  deletedAt?: string | null | undefined
}

/**
 * Writes tasks that nobody typed on this phone: those of the old app, and the demo
 * data. The classes of the old app arrive later, with the first refresh: until then
 * a task keeps their id (`replaceTimetable`). Give all the tasks to one call, or
 * their order is lost.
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
  const ownerOf = (eventUid: string): RecordFields["task"]["owner"] => {
    if (events.has(eventUid)) return { personalEvent: eventUid }
    const copy = copyPresentClass(timetable, eventUid)
    return copy ? { class: copy } : { classId: eventUid }
  }
  const writes = tasks.map(
    ({ uuid, eventUid, text, done, ...details }): DeviceWrite => ({
      do: "create",
      kind: "task",
      record: uuid,
      fields: { owner: ownerOf(eventUid.trim()), text, done },
      details,
    }),
  )
  writeDeviceData(writes, { tx })
}
