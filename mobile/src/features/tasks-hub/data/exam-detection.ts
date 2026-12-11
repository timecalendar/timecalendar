import {
  type CalendarEvent,
  foldExamText,
  hasExamKeyword,
  isExamCalendarEvent,
} from "@/features/calendar/data"

// The countdown strip's exam test is the canonical detector (server type for a
// synced event, then unambiguous keywords in the title or a tag): see
// @/features/calendar/data/exam-detection.

export { hasExamKeyword }

/** Lower-cases and strips diacritics: "Contrôle" → "controle". */
export const foldText = foldExamText

export function isExamEvent(
  event: Pick<CalendarEvent, "identity" | "title" | "originalTitle" | "tags">,
  examTypeUids: ReadonlySet<string>,
): boolean {
  return isExamCalendarEvent(event, examTypeUids)
}
