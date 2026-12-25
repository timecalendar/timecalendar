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

export const emptyHiddenEvents: Real["emptyHiddenEvents"] = () => ({
  uidHiddenEvents: [],
  namedHiddenEvents: [],
})
const nothingHidden = emptyHiddenEvents()
const emptyBook = (): ClassMarks.MarkBook => ({
  hidden: nothingHidden,
  exams: emptyExamOverrides(),
  hiddenSubjects: [],
  hiddenClasses: [],
  lostHides: [],
  lostExams: [],
})

let book = emptyBook()
const undone = new Map<ClassMarks.MarkUndo, ClassMarks.MarkBook>()
const listeners = new Set<() => void>()

function showBook(next: ClassMarks.MarkBook): ClassMarks.MarkUndo {
  const undo: ClassMarks.MarkUndo = []
  undone.set(undo, book)
  book = next
  for (const listener of listeners) listener()
  return undo
}
const show = (exams: ExamOverridesSet) => showBook({ ...book, exams })

export const resetMarks = (): void => void showBook(emptyBook())
export const getExams = (): ExamOverridesSet => book.exams
/** The marked exams whose class is gone. */
export const setLostExams = (lostExams: readonly ClassMarks.LostExam[]): void =>
  void showBook({ ...book, lostExams })

export const useHiddenEvents: Real["useHiddenEvents"] = () => nothingHidden

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}
export const useExamOverrides: Real["useExamOverrides"] = () =>
  useSyncExternalStore(subscribe, getExams)
export const useMarkBook: Real["useMarkBook"] = () =>
  useSyncExternalStore(subscribe, () => book)

/** Nothing refreshes in these tests: a class has the id it was shown with. */
const uidOf = (target: ClassMarks.ClassToMark): string =>
  typeof target === "string" ? target : (target.uid ?? "")

export const setClassExam: Real["setClassExam"] = (target, exam) => {
  const uid = uidOf(target)
  return show(
    exam === "forced"
      ? withForcedExamUid(book.exams, uid)
      : exam === "dismissed"
        ? withDismissedExamUid(book.exams, uid)
        : withClearedExamUid(book.exams, uid),
  )
}

export const setSubjectExam: Real["setSubjectExam"] = (key, exam, toClear) => {
  const uid = toClear && uidOf(toClear)
  return show(
    exam === "forced"
      ? withForcedExamSubject(book.exams, key, uid)
      : exam === "dismissed"
        ? withDismissedExamSubject(book.exams, key, uid)
        : withClearedExamSubject(book.exams, key, uid),
  )
}

export const removeLostExam: Real["removeLostExam"] = (key) =>
  showBook({
    ...book,
    lostExams: book.lostExams.filter((exam) => exam.key !== key),
  })

export const undoMarks: Real["undoMarks"] = (edits) => {
  showBook(undone.get(edits) ?? book)
}
