import {
  emptyExamOverrides,
  type ExamOverridesSet,
} from "@timecalendar/client-core/exams"

import { isStringArray, STORAGE_KEYS } from "@/storage"

// The student's own exam marks, kept on the device through @/storage as one
// JSON blob (mirroring hidden-events), so they survive every drop+replace
// calendar sync. What a mark means is a shared rule (client-core/src/exams).

export const EXAM_OVERRIDES_KEYS = {
  set: STORAGE_KEYS.examOverrides,
} as const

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
