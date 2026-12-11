import type { CalendarEvent } from "@/features/calendar/data"

// Exam detection. The server tags a synced event's `type` as `exam` when the
// school's feed says so (read from calendar_events.type by ./sources); schools
// that don't classify still name their exams, so the title and tag names are
// matched too — French first (examen, partiel, contrôle, épreuve, DS) with the
// English "exam". Word-bounded on letters/digits (not \b, which treats an
// accented letter as a boundary), case-insensitive.
const EXAM_WORD =
  /(^|[^\p{L}\p{N}])(exam(en)?s?|partiels?|contr[ôo]les?|[ée]preuves?|ds)(?=$|[^\p{L}\p{N}])/iu

export function looksLikeExam(text: string | undefined): boolean {
  return text !== undefined && EXAM_WORD.test(text)
}

export function isExamEvent(
  event: Pick<CalendarEvent, "identity" | "title" | "tags">,
  examUids: ReadonlySet<string>,
): boolean {
  return (
    examUids.has(event.identity.uid) ||
    looksLikeExam(event.title) ||
    event.tags.some(looksLikeExam)
  )
}
