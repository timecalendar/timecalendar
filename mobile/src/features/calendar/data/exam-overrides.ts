import type { ExamOverridesSet } from "@timecalendar/client-core/exams"

// The exam marks as one text: a value that a list can compare and wait on.

export const encodeExamOverrides = ({
  forcedUids,
  dismissedUids,
  forcedSubjects,
  dismissedSubjects,
}: ExamOverridesSet): string =>
  JSON.stringify({
    forcedUids,
    dismissedUids,
    forcedSubjects,
    dismissedSubjects,
  })

export const parseExamOverrides = (text: string): ExamOverridesSet =>
  JSON.parse(text) as ExamOverridesSet
