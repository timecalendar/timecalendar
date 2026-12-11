import type { CalendarEvent } from "@/features/calendar/data"

// Exam detection for the countdown strip. An event is an exam when the server
// typed it `exam` (calendar_events.type, synced events only), or when its title
// or one of its tags carries an exam keyword in French or English. Matching is
// whole-word on an accent-folded, lower-cased copy, so "Contrôle", "CONTROLE"
// and "contrôles" all match while "Words" never matches "ds" and "Morale"
// never matches "oral".

const EXAM_WORDS: ReadonlySet<string> = new Set([
  "exam",
  "exams",
  "examen",
  "examens",
  "examination",
  "examinations",
  "partiel",
  "partiels",
  "ds",
  "controle",
  "controles",
  "galop",
  "galops",
  "evaluation",
  "evaluations",
  "oral",
  "oraux",
  "soutenance",
  "soutenances",
  "midterm",
  "midterms",
])

// Numbered tests ("DS1", "DS 2" is already two words, "ds3").
const NUMBERED_TEST = /^ds\d+$/

// U+0300–U+036F, the combining diacritical marks NFD splits accents into.
const COMBINING_MARKS = new RegExp("[\\u0300-\\u036f]", "g")

/** Lower-cases and strips diacritics: "Contrôle" → "controle". */
export function foldText(text: string): string {
  return text.normalize("NFD").replace(COMBINING_MARKS, "").toLowerCase()
}

/** True when `text` holds at least one whole exam keyword. */
export function hasExamKeyword(text: string | undefined): boolean {
  if (text === undefined || text.length === 0) return false
  return foldText(text)
    .split(/[^a-z0-9]+/)
    .some((word) => EXAM_WORDS.has(word) || NUMBERED_TEST.test(word))
}

export function isExamEvent(
  event: Pick<CalendarEvent, "identity" | "title" | "tags">,
  examTypeUids: ReadonlySet<string>,
): boolean {
  if (
    event.identity.source === "synced" &&
    examTypeUids.has(event.identity.uid)
  ) {
    return true
  }
  return hasExamKeyword(event.title) || event.tags.some(hasExamKeyword)
}
