import {
  normalizeSubjectKey,
  type SubjectKey,
} from "@timecalendar/client-core/subjects"

import { clearLostMarks, findTitle, markSubject, markUid } from "./edits"
import type { MarkRows, PlacedMarks } from "./match"
import { editMarks, type MarkUndo } from "./store"
import type { Marks } from "./types"

// What the student can do with the marks. Each action is saved whole or not at all, and
// gives what takes it back. A throw means that nothing was saved.

function editsOnUid(
  rows: MarkRows,
  placed: PlacedMarks,
  uid: string,
  marks: Marks,
) {
  const edits = markUid(rows, placed, uid, marks)
  if (edits === null) throw new Error("This class cannot be marked")
  return edits
}

export const hideClass = (uid: string): MarkUndo =>
  editMarks((rows, placed) => editsOnUid(rows, placed, uid, { hidden: true }))

/** Hides every class of a subject, by the name the school gives it. */
export const hideSubject = (title: string): MarkUndo =>
  editMarks((rows) =>
    markSubject(
      rows,
      normalizeSubjectKey(title),
      { hidden: true },
      title.trim(),
    ),
  )

/** What the student shows again, in one action. */
export interface ShowAgain {
  /** Names or keys of subjects. */
  subjects?: readonly string[]
  /** Ids of classes of the timetable. */
  classes?: readonly string[]
  /** Records whose class is not in the timetable. */
  lost?: readonly string[]
}

export const showAgain = ({
  subjects = [],
  classes = [],
  lost = [],
}: ShowAgain): MarkUndo =>
  editMarks((rows, placed) => [
    ...subjects.flatMap((subject) =>
      markSubject(
        rows,
        normalizeSubjectKey(subject),
        { hidden: null },
        undefined,
      ),
    ),
    ...classes.flatMap((uid) =>
      editsOnUid(rows, placed, uid, { hidden: null }),
    ),
    ...clearLostMarks(placed, lost, { hidden: null }),
  ])

/** `null` gives the class back to its subject, then to the detection. */
export const setClassExam = (
  uid: string,
  exam: "forced" | "dismissed" | null,
): MarkUndo =>
  editMarks((rows, placed) => editsOnUid(rows, placed, uid, { exam }))

/** Takes the exam mark off a record whose class is not in the timetable. */
export const removeLostExam = (key: string): MarkUndo =>
  editMarks((_, placed) => clearLostMarks(placed, [key], { exam: null }))

/** Marks a whole subject, and takes away the mark that one of its classes had. */
export const setSubjectExam = (
  key: SubjectKey,
  exam: "forced" | "dismissed" | null,
  uidToClear?: string,
): MarkUndo =>
  editMarks((rows, placed) =>
    // A class without a title has no subject to mark, and keeps its own mark.
    key === ""
      ? []
      : [
          ...markSubject(rows, key, { exam }, findTitle(placed, key)),
          ...(uidToClear === undefined
            ? []
            : (markUid(rows, placed, uidToClear, { exam: null }) ?? [])),
        ],
  )
