import {
  and,
  classMarks,
  isNotNull,
  isNull,
  type StudentEdit,
  type Transaction,
  writeStudentEdits,
} from "@/db"
import {
  copyPresentClass,
  loadTimetable,
} from "@/features/event-checklists/data/timetable"

import { importOldMarks } from "./import"

/**
 * A mark that only knows the id of its class takes a copy of the class that has this id
 * now. The student did nothing: an account keeps the copy it already has.
 */
function saveMarkCopies(tx: Transaction): void {
  const waiting = tx
    .select({ key: classMarks.key, classUid: classMarks.classUid })
    .from(classMarks)
    .where(and(isNull(classMarks.class), isNotNull(classMarks.classUid)))
    .all()
  if (waiting.length === 0) return
  const timetable = loadTimetable(tx)
  const edits = waiting.flatMap(({ key, classUid }): StudentEdit[] => {
    const copy = copyPresentClass(timetable, classUid!)
    return copy
      ? [
          {
            do: "change",
            kind: "classMark",
            record: key,
            fields: { class: copy },
            isRepair: true,
          },
        ]
      : []
  })
  writeStudentEdits(edits, { tx })
}

/** Turns the old texts into rows, and gives a copy to the marks that lack one. */
export function saveMarks(tx: Transaction): void {
  importOldMarks(tx)
  saveMarkCopies(tx)
}

/**
 * Every replacement of the timetable goes through here: the marks take a copy of the
 * old classes before they go, then of those that just arrived.
 */
export function replaceMarkedClasses<T>(tx: Transaction, replace: () => T): T {
  saveMarks(tx)
  const result = replace()
  saveMarkCopies(tx)
  return result
}
