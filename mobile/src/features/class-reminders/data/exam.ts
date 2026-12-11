import {
  type CalendarEvent,
  hasExamKeyword,
  isExamCalendarEvent,
} from "@/features/calendar/data"

// Exam detection for reminders is the canonical detector (server type for a
// synced event, then unambiguous keywords in the title or a tag): see
// @/features/calendar/data/exam-detection. A false positive moves a reminder
// an hour early, which is why it only matches unambiguous patterns.

export function looksLikeExam(text: string | undefined): boolean {
  return hasExamKeyword(text)
}

export function isExamEvent(
  event: Pick<CalendarEvent, "identity" | "title" | "originalTitle" | "tags">,
  examUids: ReadonlySet<string>,
): boolean {
  return isExamCalendarEvent(event, examUids)
}
