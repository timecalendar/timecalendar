import {
  emptyExamOverrides,
  type ExamOverridesSet,
  withClearedExamSubject,
  withClearedExamUid,
  withDismissedExamSubject,
  withDismissedExamUid,
  withForcedExamSubject,
  withForcedExamUid,
} from "@timecalendar/client-core/exams"
import { useSyncExternalStore } from "react"

import type * as ClassMarks from "@/features/class-marks/data"

// The marks in memory, for the tests of a screen, which have no database:
//
//   jest.mock("@/features/class-marks/data", () =>
//     jest.requireActual<object>("@/test-support/class-marks"),
//   )

type Real = typeof ClassMarks

let exams = emptyExamOverrides()
const undone = new Map<ClassMarks.MarkUndo, ExamOverridesSet>()
const listeners = new Set<() => void>()

function show(next: ExamOverridesSet): ClassMarks.MarkUndo {
  const undo: ClassMarks.MarkUndo = []
  undone.set(undo, exams)
  exams = next
  for (const listener of listeners) listener()
  return undo
}

export const resetMarks = (): void => void show(emptyExamOverrides())
export const getExams = (): ExamOverridesSet => exams

export const emptyHiddenEvents: Real["emptyHiddenEvents"] = () => ({
  uidHiddenEvents: [],
  namedHiddenEvents: [],
})
const nothingHidden = emptyHiddenEvents()
export const useHiddenEvents: Real["useHiddenEvents"] = () => nothingHidden

export const useExamOverrides: Real["useExamOverrides"] = () =>
  useSyncExternalStore((listener) => {
    listeners.add(listener)
    return () => void listeners.delete(listener)
  }, getExams)

export const setClassExam: Real["setClassExam"] = (uid, exam) =>
  show(
    exam === "forced"
      ? withForcedExamUid(exams, uid)
      : exam === "dismissed"
        ? withDismissedExamUid(exams, uid)
        : withClearedExamUid(exams, uid),
  )

export const setSubjectExam: Real["setSubjectExam"] = (key, exam, uid) =>
  show(
    exam === "forced"
      ? withForcedExamSubject(exams, key, uid)
      : exam === "dismissed"
        ? withDismissedExamSubject(exams, key, uid)
        : withClearedExamSubject(exams, key, uid),
  )

export const undoMarks: Real["undoMarks"] = (edits) => {
  show(undone.get(edits) ?? exams)
}
