import type { SubjectKey } from "@timecalendar/client-core/subjects"

import {
  type MarkUndo,
  removeLostExam,
  setClassExam,
  setSubjectExam,
  undoMarks,
} from "@/features/class-marks/data"
import { useRecordedAction } from "@/hooks/use-recorded-action"

/** What takes the action back, nothing when it was not saved. */
type Saved = MarkUndo | undefined

export interface ExamOverrideActions {
  markByUid: (uid: string) => Saved
  dismissByUid: (uid: string) => Saved
  /** The class follows its subject again, then the detection. */
  clearByUid: (uid: string) => Saved
  /** `uidToClear`: the class it was done from loses the mark of its own. */
  markBySubject: (key: SubjectKey, uidToClear?: string) => Saved
  dismissBySubject: (key: SubjectKey, uidToClear?: string) => Saved
  clearBySubject: (key: SubjectKey, uidToClear?: string) => Saved
  /** `key`: the record of a mark whose class is gone. */
  removeLost: (key: string) => Saved
  /** Takes back one action, and leaves every mark made since. */
  undo: (edits: MarkUndo) => boolean
  failed: boolean
}

/** What a screen does with the exam marks. A failure is reported here. */
export function useExamOverrideActions(): ExamOverrideActions {
  const { run, failed } = useRecordedAction("exam-overrides")
  const save = (action: string, write: () => MarkUndo): Saved => {
    let edits: Saved
    run(action, () => {
      edits = write()
    })
    return edits
  }
  return {
    markByUid: (uid) => save("markByUid", () => setClassExam(uid, "forced")),
    dismissByUid: (uid) =>
      save("dismissByUid", () => setClassExam(uid, "dismissed")),
    clearByUid: (uid) => save("clearByUid", () => setClassExam(uid, null)),
    markBySubject: (key, uid) =>
      save("markBySubject", () => setSubjectExam(key, "forced", uid)),
    dismissBySubject: (key, uid) =>
      save("dismissBySubject", () => setSubjectExam(key, "dismissed", uid)),
    clearBySubject: (key, uid) =>
      save("clearBySubject", () => setSubjectExam(key, null, uid)),
    removeLost: (key) => save("removeLost", () => removeLostExam(key)),
    undo: (edits) => run("undo", () => undoMarks(edits)),
    failed,
  }
}
