import {
  classMarks,
  isNull,
  placeLearned,
  type StudentEdit,
  type Transaction,
  writeStudentEdits,
} from "@/db"
import {
  copyPresentClass,
  hasEmptyCalendar,
  hasUnansweredCalendar,
  type StudentTimetable,
  loadTimetable,
  loneAliases,
  sourcesByUid,
} from "@/features/event-checklists/data/timetable"

import { importOldMarks } from "./import"
import { findIdOfMark } from "./match"

/**
 * A mark that only knows the id of its class takes a copy of the class that has this id
 * now. The student did nothing: an account keeps the copy it already has.
 *
 * A mark of an account can be on a class of a calendar that still loads, while another
 * calendar uses the same id: its copy, which is for ever, waits until all have classes.
 */
function saveMarkCopies(
  tx: Transaction,
  received?: ReadonlySet<string>,
  before?: StudentTimetable,
): StudentTimetable | undefined {
  const waiting = tx
    .select({ key: classMarks.key, classUid: classMarks.classUid })
    .from(classMarks)
    .where(isNull(classMarks.class))
    .all()
  if (waiting.length === 0) return
  const waitForAccount =
    waiting.some(({ classUid }) => classUid === null) && hasEmptyCalendar(tx)
  const timetable = loadTimetable(tx)
  const pending = hasUnansweredCalendar(timetable, received)
  const supplied = sourcesByUid(timetable)
  const former = sourcesByUid(before)
  const survivors = loneAliases(timetable)
  const edits = waiting.flatMap((mark): StudentEdit[] => {
    const uid =
      findIdOfMark(mark, timetable) ?? (before && findIdOfMark(mark, before))
    if (!uid) return []
    const previousSources = former.get(uid)
    const lost =
      previousSources &&
      !before?.classes.has(uid) &&
      [...previousSources].some((id) => !supplied.get(uid)?.has(id))
    if (lost || survivors.has(uid))
      return [
        {
          do: "change",
          kind: "classMark",
          record: mark.key,
          fields: {},
          details: { classUid: "" },
          isRepair: true,
        },
      ]
    if (
      (waitForAccount && mark.classUid === null) ||
      (supplied.has(uid) && !timetable.classes.has(uid))
    )
      return []
    // A deferred copy still belongs to the class before the school changed it.
    const previous =
      mark.classUid && before ? copyPresentClass(before, uid) : null
    if (pending && !previous) return []
    const copy = previous ?? copyPresentClass(timetable, uid)
    return copy
      ? [
          {
            do: "change",
            kind: "classMark",
            record: mark.key,
            fields: { class: copy },
            isRepair: true,
          },
        ]
      : []
  })
  if (edits.length > 0) writeStudentEdits(edits, { tx })
  return timetable
}

/** Turns the old texts into rows, and gives a copy to the marks that lack one. */
export function saveMarks(tx: Transaction): StudentTimetable | undefined {
  placeLearned(tx)
  importOldMarks(tx)
  return saveMarkCopies(tx)
}

/**
 * Every replacement of the timetable goes through here: the marks take a copy of the
 * old classes before they go, then of those that just arrived.
 */
export function replaceMarkedClasses<T>(
  tx: Transaction,
  replace: () => T,
  received?: ReadonlySet<string>,
): T {
  const before = saveMarks(tx)
  const result = replace()
  saveMarkCopies(tx, received, before)
  return result
}
