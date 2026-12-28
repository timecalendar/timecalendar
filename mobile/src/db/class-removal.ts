import {
  copyClass,
  getIdOnlyMarkKey,
  indexTimetable,
} from "@timecalendar/client-core/classes"
import { desc, isNull } from "drizzle-orm"

import { classSourceColumns, preferredClass } from "./class-rows"
import {
  calendarEvents,
  checklistItems,
  classMarks,
  userCalendars,
} from "./schema"
import type { StudentEdit, Transaction } from "./write-records"

type Repair = Extract<StudentEdit, { do: "change" }>

/**
 * Both a local delete and an account removal come through here. A first
 * partial refresh may have left an edit waiting for another calendar.
 * Take the last known copy, or leave an ambiguous edit on no class.
 */
export function copiesBeforeRemoval(
  tx: Transaction,
  calendarId: string,
): Repair[] {
  const tasks = tx
    .select({ uuid: checklistItems.uuid, uid: checklistItems.eventUid })
    .from(checklistItems)
    .where(isNull(checklistItems.owner))
    .all()
  const marks = tx
    .select({ key: classMarks.key, uid: classMarks.classUid })
    .from(classMarks)
    .where(isNull(classMarks.class))
    .all()
  if (!tasks.length && !marks.length) return []

  const rows = tx
    .select(classSourceColumns)
    .from(calendarEvents)
    .orderBy(desc(preferredClass))
    .all()
  const removed = new Map(
    rows
      .filter((row) => row.calendarId === calendarId)
      .map((row) => [row.uid, row]),
  )
  if (!removed.size) return []
  const calendars = tx
    .select({ id: userCalendars.id })
    .from(userCalendars)
    .all()
  const timetable = indexTimetable(rows, calendars)
  const present = new Map<string, (typeof rows)[number]>()
  for (const row of rows)
    if (!row.displayUid && !present.has(row.uid)) present.set(row.uid, row)
  function copy(uid: string) {
    const row = present.get(uid)
    return row && copyClass(row, timetable)
  }

  const edits: Repair[] = []
  for (const task of tasks) {
    const uid = task.uid.trim()
    if (!removed.has(uid)) continue
    const saved = copy(uid)
    edits.push({
      do: "change",
      kind: "task",
      record: task.uuid,
      fields: { owner: saved ? { class: saved } : { classId: uid } },
      isRepair: true,
    })
  }
  const byKey = new Map<string, string>()
  if (marks.some((mark) => mark.uid === null))
    for (const row of removed.values()) {
      if (!row.displayUid) continue
      const key = getIdOnlyMarkKey(row.uid)
      if (key) byKey.set(key, row.uid)
    }
  for (const mark of marks) {
    // An account mark without a local id still waits for all calendars,
    // unless the removal made its id permanently ambiguous.
    const uid = mark.uid ?? byKey.get(mark.key)
    if (!uid || !removed.has(uid)) continue
    const saved = copy(uid)
    edits.push({
      do: "change",
      kind: "classMark",
      record: mark.key,
      fields: saved ? { class: saved } : {},
      ...(!saved && { details: { classUid: "" } }),
      isRepair: true,
    })
  }
  return edits
}
