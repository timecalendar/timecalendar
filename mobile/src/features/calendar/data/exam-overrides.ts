import { isStringArray, STORAGE_KEYS } from "@/storage"

const ZERO_WIDTH = /[\u200B\u200C\u2060\uFEFF]/gu

/**
 * Normalizes a course feed title into a stable subject key (matches
 * `subject-customization/data/normalize.ts` verbatim: NFC, drop zero-width,
 * collapse whitespace, trim, lowercase).
 */
export function normalizeExamSubjectKey(rawTitle: string | undefined): string {
  if (rawTitle === undefined) return ""
  return rawTitle
    .normalize("NFC")
    .replace(ZERO_WIDTH, "")
    .replace(/\s+/gu, " ")
    .trim()
    .toLowerCase()
}

// Device-local tri-state exam overrides, stored through @/storage as one JSON
// blob (mirroring hidden-events). Survives every drop+replace calendar sync:
//  - occurrence lists (`forcedUids` / `dismissedUids`) target one session;
//  - subject lists (`forcedSubjects` / `dismissedSubjects`) target every
//    occurrence sharing a normalized feed title (e.g. "ECOS" or a false
//    positive like "TD Préparation Examen").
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

export const EXAM_OVERRIDES_KEYS = {
  set: STORAGE_KEYS.examOverrides,
} as const

export function emptyExamOverrides(): ExamOverridesSet {
  return {
    forcedUids: [],
    dismissedUids: [],
    forcedSubjects: [],
    dismissedSubjects: [],
  }
}

export const EMPTY_EXAM_OVERRIDES: ExamOverridesSet = emptyExamOverrides()

export function parseExamOverrides(raw: string | undefined): ExamOverridesSet {
  if (raw === undefined) return emptyExamOverrides()
  try {
    const parsed: unknown = JSON.parse(raw)
    if (parsed === null || typeof parsed !== "object") {
      return emptyExamOverrides()
    }
    const record = parsed as Record<string, unknown>
    return {
      forcedUids: isStringArray(record.forcedUids) ? record.forcedUids : [],
      dismissedUids: isStringArray(record.dismissedUids)
        ? record.dismissedUids
        : [],
      forcedSubjects: isStringArray(record.forcedSubjects)
        ? record.forcedSubjects
        : [],
      dismissedSubjects: isStringArray(record.dismissedSubjects)
        ? record.dismissedSubjects
        : [],
    }
  } catch {
    return emptyExamOverrides()
  }
}

export function encodeExamOverrides(set: ExamOverridesSet): string {
  return JSON.stringify({
    forcedUids: set.forcedUids,
    dismissedUids: set.dismissedUids,
    forcedSubjects: set.forcedSubjects,
    dismissedSubjects: set.dismissedSubjects,
  })
}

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
  const key = normalizeExamSubjectKey(rawTitleOrKey)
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
  const key = normalizeExamSubjectKey(rawTitleOrKey)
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
  const key = normalizeExamSubjectKey(rawTitleOrKey)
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
  const key = normalizeExamSubjectKey(rawTitleOrKey)
  if (key === "") return "auto"
  if (set.forcedSubjects.includes(key)) return "forced"
  if (set.dismissedSubjects.includes(key)) return "dismissed"
  return "auto"
}
