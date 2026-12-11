import {
  type CalendarEvent,
  type ExamOverridesInput,
  type ExamResolution,
  foldExamText,
  hasExamKeyword,
  isExamCalendarEvent,
  resolveExamCalendarEvent,
} from "@/features/calendar/data"

// The countdown strip's exam test is the canonical detector (local overrides
// first, then server type for a synced event, then unambiguous keywords in the
// title or a tag): see @/features/calendar/data/exam-detection.

export { hasExamKeyword }

/** Lower-cases and strips diacritics: "Contrôle" → "controle". */
export const foldText = foldExamText

export function isExamEvent(
  event: Pick<CalendarEvent, "identity" | "title" | "originalTitle" | "tags">,
  examTypeUids: ReadonlySet<string>,
  overrides?: ExamOverridesInput | undefined,
): boolean {
  return isExamCalendarEvent(event, examTypeUids, overrides)
}

export function resolveExamEvent(
  event: Pick<CalendarEvent, "identity" | "title" | "originalTitle" | "tags">,
  examTypeUids: ReadonlySet<string>,
  overrides?: ExamOverridesInput | undefined,
): ExamResolution {
  return resolveExamCalendarEvent(event, examTypeUids, overrides)
}
