import { findClass, type SavedClass } from "@timecalendar/client-core/classes"
import {
  normalizeSubjectKey,
  type SubjectKey,
} from "@timecalendar/client-core/subjects"

import { displayIdOf } from "@/features/event-checklists/data/timetable"
import type { DateToHold } from "@/features/personal-events/data"

import { clearLostMarks, findTitle, markSubject, markUid } from "./edits"
import type { MarkRows, PlacedMarks } from "./match"
import { editMarks, type MarkUndo } from "./store"
import type { Marks } from "./types"

// What the student can do with the marks. Each action is saved whole or not at all, and
// gives what takes it back. A throw means that nothing was saved.

/**
 * An id, or the class as the screen showed it. Give the class when a question is asked
 * first: a refresh can give its id to another one before the answer.
 */
export type ClassToMark = string | SavedClass

/** An event of the student takes an exam mark on the date of the screen. */
export type ExamTarget = ClassToMark | DateToHold

/**
 * Its id today. Undefined for a class that was shown, and is gone. One with another title
 * is not the class the student saw, even with the same id and start.
 */
function uidOf(
  { timetable: { index, classes } }: PlacedMarks,
  target: ClassToMark,
): string | undefined {
  if (typeof target === "string") return target
  const current = target.uid && classes.get(target.uid)
  const saved =
    current && current.displayUid ? { ...target, uid: current.uid } : target
  const found = findClass(saved, index)?.events[0]
  return found && index.keyOf(found.title) === index.keyOf(target.title)
    ? displayIdOf(found)
    : undefined
}

function editsOnClass(
  rows: MarkRows,
  placed: PlacedMarks,
  target: ClassToMark,
  marks: Marks,
) {
  const uid = uidOf(placed, target)
  const edits = uid === undefined ? null : markUid(rows, placed, uid, marks)
  if (edits === null) throw new Error("This class cannot be marked")
  return edits
}

export const hideClass = (target: ClassToMark): MarkUndo =>
  editMarks((rows, placed) =>
    editsOnClass(rows, placed, target, { hidden: true }),
  )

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
  /** Their stored keys, used as they are: the key of a key can be another one. */
  subjects?: readonly SubjectKey[]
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
    ...subjects.flatMap((key) =>
      markSubject(rows, key, { hidden: null }, undefined),
    ),
    ...classes.flatMap((uid) =>
      editsOnClass(rows, placed, uid, { hidden: null }),
    ),
    ...clearLostMarks(placed, lost, { hidden: null }),
  ])

/** `null` gives the class back to its subject, then to the detection. */
export const setClassExam = (
  target: ExamTarget,
  exam: "forced" | "dismissed" | null,
): MarkUndo =>
  typeof target === "object" && "zone" in target
    ? editMarks(
        (rows, placed, held = target.uid) =>
          editsOnClass(rows, placed, held, { exam }),
        target,
      )
    : editMarks((rows, placed) => editsOnClass(rows, placed, target, { exam }))

/** Takes the exam mark off a record whose class is not in the timetable. */
export const removeLostExam = (key: string): MarkUndo =>
  editMarks((_, placed) => clearLostMarks(placed, [key], { exam: null }))

/** Marks a whole subject, and takes away the mark that one of its classes had. */
export const setSubjectExam = (
  key: SubjectKey,
  exam: "forced" | "dismissed" | null,
  toClear?: ClassToMark,
): MarkUndo =>
  editMarks((rows, placed) => {
    // A class without a title has no subject to mark, and keeps its own mark.
    if (key === "") return []
    // A class that is gone has no mark on screen: the subject still takes its own.
    const uid = toClear && uidOf(placed, toClear)
    return [
      ...markSubject(rows, key, { exam }, findTitle(placed, key)),
      ...(uid === undefined
        ? []
        : (markUid(rows, placed, uid, { exam: null }) ?? [])),
    ]
  })
