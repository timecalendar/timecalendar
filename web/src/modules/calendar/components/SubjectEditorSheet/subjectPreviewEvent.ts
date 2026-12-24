import type { SubjectExamOverride } from "@timecalendar/client-core/exams"
import { cutTitle } from "../../business/longTitles"
import {
  formatSubjectDisplayTitle,
  type DistinctSubject,
} from "../../business/subjectOverrides"
import type { WorkspaceEvent } from "../../types"

export type SubjectPreviewFields = {
  customTitle: string
  color: string
  emoji: string
  examRule: SubjectExamOverride
}

/** A sample course styled by the rule being edited, for the live preview. */
export function buildSubjectPreviewEvent(
  subject: DistinctSubject,
  { customTitle, color, emoji, examRule }: SubjectPreviewFields,
): WorkspaceEvent {
  const title = formatSubjectDisplayTitle(cutTitle(subject.rawTitle), {
    rawTitle: subject.rawTitle,
    customTitle: customTitle.trim() || undefined,
    emoji: emoji || undefined,
  })
  return {
    key: `preview:${subject.key}`,
    uid: `preview:${subject.key}`,
    title,
    start: "2026-12-15T08:00:00.000Z",
    end: "2026-12-15T10:00:00.000Z",
    allDay: false,
    type: examRule === "forced" ? "exam" : "cm",
    color,
    location: "Amphi A",
    description: null,
    teachers: [],
    tags: [],
    canceled: false,
    calendarId: "preview",
    calendarName: "Aperçu",
    calendarColor: color,
  }
}
