import { normalizeSubjectKey } from "../subjects"

// The student's own exam marks, in three states (forced, dismissed, automatic):
//  - occurrence lists (`forcedUids` / `dismissedUids`) target one session;
//  - subject lists (`forcedSubjects` / `dismissedSubjects`) target every
//    session whose title has the same subject key.
// Occurrence overrides always beat subject overrides, which beat automatic
// detection (server type / title keyword).

export interface ExamOverridesSet {
  forcedUids: string[]
  dismissedUids: string[]
  forcedSubjects: string[]
  dismissedSubjects: string[]
}

export interface ExamOverridesLookup {
  forcedUids: ReadonlySet<string>
  dismissedUids: ReadonlySet<string>
  forcedSubjects: ReadonlySet<string>
  dismissedSubjects: ReadonlySet<string>
}

export type SubjectExamOverride = "auto" | "forced" | "dismissed"

export function emptyExamOverrides(): ExamOverridesSet {
  return {
    forcedUids: [],
    dismissedUids: [],
    forcedSubjects: [],
    dismissedSubjects: [],
  }
}

export const EMPTY_EXAM_OVERRIDES: ExamOverridesSet =
  Object.freeze(emptyExamOverrides())

export function toExamOverridesLookup(
  set: ExamOverridesSet | ExamOverridesLookup,
): ExamOverridesLookup {
  if (set.forcedUids instanceof Set) return set as ExamOverridesLookup
  const raw = set as ExamOverridesSet
  return {
    forcedUids: new Set(raw.forcedUids),
    dismissedUids: new Set(raw.dismissedUids),
    forcedSubjects: new Set(raw.forcedSubjects),
    dismissedSubjects: new Set(raw.dismissedSubjects),
  }
}

function addUnique(list: readonly string[], value: string): string[] {
  return list.includes(value) ? [...list] : [...list, value]
}

function removeValue(list: readonly string[], value: string): string[] {
  return list.filter((item) => item !== value)
}

export function withForcedExamUid(
  set: ExamOverridesSet,
  uid: string,
): ExamOverridesSet {
  const trimmed = uid.trim()
  if (trimmed === "") return set
  return {
    ...set,
    forcedUids: addUnique(set.forcedUids, trimmed),
    dismissedUids: removeValue(set.dismissedUids, trimmed),
  }
}

export function withDismissedExamUid(
  set: ExamOverridesSet,
  uid: string,
): ExamOverridesSet {
  const trimmed = uid.trim()
  if (trimmed === "") return set
  return {
    ...set,
    forcedUids: removeValue(set.forcedUids, trimmed),
    dismissedUids: addUnique(set.dismissedUids, trimmed),
  }
}

export function withClearedExamUid(
  set: ExamOverridesSet,
  uid: string,
): ExamOverridesSet {
  const trimmed = uid.trim()
  if (trimmed === "") return set
  return {
    ...set,
    forcedUids: removeValue(set.forcedUids, trimmed),
    dismissedUids: removeValue(set.dismissedUids, trimmed),
  }
}

export function withForcedExamSubject(
  set: ExamOverridesSet,
  rawTitleOrKey: string,
  uidToClear?: string,
): ExamOverridesSet {
  const key = normalizeSubjectKey(rawTitleOrKey)
  if (key === "") return set
  const base =
    uidToClear === undefined ? set : withClearedExamUid(set, uidToClear)
  return {
    ...base,
    forcedSubjects: addUnique(base.forcedSubjects, key),
    dismissedSubjects: removeValue(base.dismissedSubjects, key),
  }
}

export function withDismissedExamSubject(
  set: ExamOverridesSet,
  rawTitleOrKey: string,
  uidToClear?: string,
): ExamOverridesSet {
  const key = normalizeSubjectKey(rawTitleOrKey)
  if (key === "") return set
  const base =
    uidToClear === undefined ? set : withClearedExamUid(set, uidToClear)
  return {
    ...base,
    forcedSubjects: removeValue(base.forcedSubjects, key),
    dismissedSubjects: addUnique(base.dismissedSubjects, key),
  }
}

export function withClearedExamSubject(
  set: ExamOverridesSet,
  rawTitleOrKey: string,
  uidToClear?: string,
): ExamOverridesSet {
  const key = normalizeSubjectKey(rawTitleOrKey)
  if (key === "") return set
  const base =
    uidToClear === undefined ? set : withClearedExamUid(set, uidToClear)
  return {
    ...base,
    forcedSubjects: removeValue(base.forcedSubjects, key),
    dismissedSubjects: removeValue(base.dismissedSubjects, key),
  }
}

export function getSubjectExamOverride(
  set: ExamOverridesSet,
  rawTitleOrKey: string | undefined,
): SubjectExamOverride {
  const key = normalizeSubjectKey(rawTitleOrKey)
  if (key === "") return "auto"
  if (set.forcedSubjects.includes(key)) return "forced"
  if (set.dismissedSubjects.includes(key)) return "dismissed"
  return "auto"
}
