import type { ExamOverridesSet } from "@timecalendar/client-core/exams"
import type { SubjectKey } from "@timecalendar/client-core/subjects"

import { useRecordedAction } from "@/hooks/use-recorded-action"
import { useParsedStoredString } from "@/storage"

import { EXAM_OVERRIDES_KEYS, parseExamOverrides } from "./exam-overrides"
import {
  clearExamBySubject,
  clearExamByUid,
  dismissExamBySubject,
  dismissExamByUid,
  markExamBySubject,
  markExamByUid,
  restoreExamOverrides,
} from "./exam-overrides-store"

/** Reactive local exam overrides over the @/storage MMKV seam. */
export function useExamOverrides(): ExamOverridesSet {
  return useParsedStoredString(EXAM_OVERRIDES_KEYS.set, parseExamOverrides)
}

export interface ExamOverrideActions {
  markByUid: (uid: string) => boolean
  dismissByUid: (uid: string) => boolean
  clearByUid: (uid: string) => boolean
  markBySubject: (key: SubjectKey, uidToClear?: string) => boolean
  dismissBySubject: (key: SubjectKey, uidToClear?: string) => boolean
  clearBySubject: (key: SubjectKey, uidToClear?: string) => boolean
  restoreSnapshot: (snapshot: ExamOverridesSet) => boolean
  failed: boolean
}

export function useExamOverrideActions(): ExamOverrideActions {
  const { run, failed } = useRecordedAction("exam-overrides")

  return {
    markByUid: (uid: string) => run("markByUid", () => markExamByUid(uid)),
    dismissByUid: (uid: string) =>
      run("dismissByUid", () => dismissExamByUid(uid)),
    clearByUid: (uid: string) => run("clearByUid", () => clearExamByUid(uid)),
    markBySubject: (key: SubjectKey, uidToClear?: string) =>
      run("markBySubject", () => markExamBySubject(key, uidToClear)),
    dismissBySubject: (key: SubjectKey, uidToClear?: string) =>
      run("dismissBySubject", () => dismissExamBySubject(key, uidToClear)),
    clearBySubject: (key: SubjectKey, uidToClear?: string) =>
      run("clearBySubject", () => clearExamBySubject(key, uidToClear)),
    restoreSnapshot: (snapshot: ExamOverridesSet) =>
      run("restoreSnapshot", () => restoreExamOverrides(snapshot)),
    failed,
  }
}
