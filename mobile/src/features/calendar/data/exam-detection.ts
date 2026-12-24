import {
  EXAM_EVENT_TYPE,
  type ExamOverridesInput,
  type ExamResolution,
  resolveExamStatus,
} from "@timecalendar/client-core/exams"

import type { CalendarEvent } from "./types"

// The shared exam rules (client-core/src/exams), read from the phone's domain
// event. Search's "Exams" filter, the Tasks hub countdown, the class-reminder
// lead time and the widget badge all delegate to them.

/** Domain-event form returning the full resolution (effective flag + source). */
export function resolveExamCalendarEvent(
  event: Pick<CalendarEvent, "identity" | "title" | "originalTitle" | "tags">,
  examTypeUids: ReadonlySet<string>,
  overrides?: ExamOverridesInput | undefined,
): ExamResolution {
  const typed =
    event.identity.source === "synced" && examTypeUids.has(event.identity.uid)
  return resolveExamStatus(
    {
      uid: event.identity.uid,
      source: event.identity.source,
      type: typed ? EXAM_EVENT_TYPE : undefined,
      title: event.title,
      originalTitle: event.originalTitle,
      tags: event.tags,
    },
    overrides,
  )
}

/**
 * The domain-event form: `examTypeUids` are the synced uids the server typed
 * `exam` (the rendering domain does not carry the type). A personal event never
 * borrows a synced uid's type.
 */
export function isExamCalendarEvent(
  event: Pick<CalendarEvent, "identity" | "title" | "originalTitle" | "tags">,
  examTypeUids: ReadonlySet<string>,
  overrides?: ExamOverridesInput | undefined,
): boolean {
  return resolveExamCalendarEvent(event, examTypeUids, overrides).isExam
}
