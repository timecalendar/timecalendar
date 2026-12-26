import type { SubjectKey } from "@timecalendar/client-core/subjects"

import {
  type ClassToMark,
  type ExamTarget,
  type MarkUndo,
  removeLostExam,
  setClassExam,
  setSubjectExam,
  undoMarks,
} from "@/features/class-marks/data"
import { EventChangedError } from "@/features/personal-events/data"
import { useRecordedAction } from "@/hooks/use-recorded-action"

/** What takes the action back, nothing when it was not saved. */
type Saved = MarkUndo | undefined

export interface ExamOverrideActions {
  markByUid: (target: ExamTarget) => Saved
  dismissByUid: (target: ExamTarget) => Saved
  /** The class follows its subject again, then the detection. */
  clearByUid: (target: ExamTarget) => Saved
  /** `toClear`: the class it was done from loses the mark of its own. */
  markBySubject: (key: SubjectKey, toClear?: ClassToMark) => Saved
  dismissBySubject: (key: SubjectKey, toClear?: ClassToMark) => Saved
  clearBySubject: (key: SubjectKey, toClear?: ClassToMark) => Saved
  /** `key`: the record of a mark whose class is gone. */
  removeLost: (key: string) => Saved
  /** Takes back one action, and leaves every mark made since. */
  undo: (edits: MarkUndo) => boolean
  failed: boolean
  /** It failed because the date is not the one of the screen any more. */
  hasChanged: boolean
}

/** What a screen does with the exam marks. A failure is reported here. */
export function useExamOverrideActions(): ExamOverrideActions {
  const { run, failed, error } = useRecordedAction("exam-overrides")
  const save = (action: string, write: () => MarkUndo): Saved => {
    let edits: Saved
    run(action, () => {
      edits = write()
    })
    return edits
  }
  return {
    markByUid: (target) =>
      save("markByUid", () => setClassExam(target, "forced")),
    dismissByUid: (target) =>
      save("dismissByUid", () => setClassExam(target, "dismissed")),
    clearByUid: (target) =>
      save("clearByUid", () => setClassExam(target, null)),
    markBySubject: (key, toClear) =>
      save("markBySubject", () => setSubjectExam(key, "forced", toClear)),
    dismissBySubject: (key, toClear) =>
      save("dismissBySubject", () => setSubjectExam(key, "dismissed", toClear)),
    clearBySubject: (key, toClear) =>
      save("clearBySubject", () => setSubjectExam(key, null, toClear)),
    removeLost: (key) => save("removeLost", () => removeLostExam(key)),
    undo: (edits) => run("undo", () => undoMarks(edits)),
    failed,
    hasChanged: error instanceof EventChangedError,
  }
}
