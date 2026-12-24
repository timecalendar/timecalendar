import {
  type ExamOverridesInput,
  hasExamKeyword,
} from "@timecalendar/client-core/exams"

import {
  type CalendarEvent,
  isExamCalendarEvent,
} from "@/features/calendar/data"

// Exam detection for reminders is the canonical detector (local overrides
// first, then server type for a synced event, then unambiguous keywords in the
// title or a tag): see client-core/src/exams. A false
// positive moves a reminder an hour early, which is why it only matches
// unambiguous patterns.

export function looksLikeExam(text: string | undefined): boolean {
  return hasExamKeyword(text)
}

export function isExamEvent(
  event: Pick<CalendarEvent, "identity" | "title" | "originalTitle" | "tags">,
  examUids: ReadonlySet<string>,
  overrides?: ExamOverridesInput | undefined,
): boolean {
  return isExamCalendarEvent(event, examUids, overrides)
}
