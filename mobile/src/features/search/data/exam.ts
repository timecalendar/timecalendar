import { foldString } from "./fold"

// Exam detection for the "Exams" smart filter. A synced event the server typed
// `exam` is an exam; otherwise the folded title and tags are scanned for the
// French/English assessment vocabulary French school timetables use.
//
// Long keywords match a word PREFIX ("exam" → "exams", "examen", "examens";
// "partiel" → "partiels"); the two-letter abbreviations (DS, CC, CT) must be a
// whole word, optionally numbered ("CC2", "DS1"), so "DSI" or "accès" never
// read as an exam.

const PREFIX_KEYWORDS = [
  "exam",
  "partiel",
  "controle",
  "galop",
  "evaluation",
  "midterm",
] as const

const ABBREVIATION = /^(ds|cc|ct)\d*$/

// Course names that contain an assessment word without being an assessment.
const FALSE_POSITIVE_PHRASES = ["controle de gestion"] as const

function words(folded: string): string[] {
  return folded.split(/[^a-z0-9]+/).filter((word) => word.length > 0)
}

/** Whether free text reads as an assessment. */
export function hasExamKeyword(text: string | undefined): boolean {
  if (text === undefined) return false
  let folded = foldString(text)
  for (const phrase of FALSE_POSITIVE_PHRASES) {
    folded = folded.split(phrase).join(" ")
  }
  return words(folded).some(
    (word) =>
      ABBREVIATION.test(word) ||
      PREFIX_KEYWORDS.some((keyword) => word.startsWith(keyword)),
  )
}

export interface ExamSignals {
  type: string | undefined
  title: string | undefined
  tags: readonly string[]
}

/** Whether an event is an exam: server type first, then keywords. */
export function isExamEvent({ type, title, tags }: ExamSignals): boolean {
  if (type?.trim().toLowerCase() === "exam") return true
  return hasExamKeyword(title) || tags.some((tag) => hasExamKeyword(tag))
}
