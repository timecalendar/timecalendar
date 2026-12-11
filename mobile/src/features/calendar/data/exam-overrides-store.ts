import { getString, setString } from "@/storage"

import {
  encodeExamOverrides,
  EXAM_OVERRIDES_KEYS,
  type ExamOverridesSet,
  parseExamOverrides,
  withClearedExamSubject,
  withClearedExamUid,
  withDismissedExamSubject,
  withDismissedExamUid,
  withForcedExamSubject,
  withForcedExamUid,
} from "./exam-overrides"

// Imperative read/write seam over @/storage for local exam overrides (same
// single-write-path posture as hidden-events/data/store.ts).

export function getExamOverrides(): ExamOverridesSet {
  return parseExamOverrides(getString(EXAM_OVERRIDES_KEYS.set))
}

function writeExamOverrides(next: ExamOverridesSet): void {
  setString(EXAM_OVERRIDES_KEYS.set, encodeExamOverrides(next))
}

export function markExamByUid(uid: string): void {
  writeExamOverrides(withForcedExamUid(getExamOverrides(), uid))
}

export function dismissExamByUid(uid: string): void {
  writeExamOverrides(withDismissedExamUid(getExamOverrides(), uid))
}

export function clearExamByUid(uid: string): void {
  writeExamOverrides(withClearedExamUid(getExamOverrides(), uid))
}

export function markExamBySubject(
  rawTitleOrKey: string,
  uidToClear?: string,
): void {
  writeExamOverrides(
    withForcedExamSubject(getExamOverrides(), rawTitleOrKey, uidToClear),
  )
}

export function dismissExamBySubject(
  rawTitleOrKey: string,
  uidToClear?: string,
): void {
  writeExamOverrides(
    withDismissedExamSubject(getExamOverrides(), rawTitleOrKey, uidToClear),
  )
}

export function clearExamBySubject(
  rawTitleOrKey: string,
  uidToClear?: string,
): void {
  writeExamOverrides(
    withClearedExamSubject(getExamOverrides(), rawTitleOrKey, uidToClear),
  )
}

export function restoreExamOverrides(snapshot: ExamOverridesSet): void {
  writeExamOverrides(snapshot)
}
