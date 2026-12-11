import { useRecordedAction } from "@/hooks/use-recorded-action"
import { useParsedStoredString } from "@/storage"

import {
  EXAM_OVERRIDES_KEYS,
  type ExamOverridesSet,
  parseExamOverrides,
} from "./exam-overrides"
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
  markBySubject: (rawTitleOrKey: string, uidToClear?: string) => boolean
  dismissBySubject: (rawTitleOrKey: string, uidToClear?: string) => boolean
  clearBySubject: (rawTitleOrKey: string, uidToClear?: string) => boolean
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
    markBySubject: (rawTitleOrKey: string, uidToClear?: string) =>
      run("markBySubject", () => markExamBySubject(rawTitleOrKey, uidToClear)),
    dismissBySubject: (rawTitleOrKey: string, uidToClear?: string) =>
      run("dismissBySubject", () =>
        dismissExamBySubject(rawTitleOrKey, uidToClear),
      ),
    clearBySubject: (rawTitleOrKey: string, uidToClear?: string) =>
      run("clearBySubject", () =>
        clearExamBySubject(rawTitleOrKey, uidToClear),
      ),
    restoreSnapshot: (snapshot: ExamOverridesSet) =>
      run("restoreSnapshot", () => restoreExamOverrides(snapshot)),
    failed,
  }
}
