import type { CalendarEvent } from "@/features/calendar/data"

// Exam detection for the countdown strip. An event is an exam when the server
// typed it `exam` (calendar_events.type, synced events only), or when its title
// or one of its tags reads as an exam in French or English. Matching runs on
// whole words of an accent-folded, lower-cased copy, so "PARTIEL" and
// "partiels" match while "Words" never matches "ds".
//
// Three French words are also ordinary course names, so they only count in an
// exam-shaped phrase:
//   - "contrôle" — "Contrôle continu / de maths" yes, "Contrôle de gestion" no;
//   - "évaluation" — "Évaluation finale / de maths" yes, "Évaluation
//     financière / des enseignements" no;
//   - "oral" — "Oral d'anglais", "Épreuve orale" yes, "Anglais oral" no.

// Words that name an exam on their own.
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
  "galop",
  "galops",
  "soutenance",
  "soutenances",
  "midterm",
  "midterms",
])

// Numbered tests: "DS1", "ds3".
const NUMBERED_TEST = /^ds\d+$/

const CONTROLE = new Set(["controle", "controles"])
const EVALUATION = new Set(["evaluation", "evaluations"])
const ORAL = new Set(["oral", "orale", "oraux", "orales"])

// Small words skipped when looking for the word a keyword qualifies.
const LINKING_WORDS = new Set(["de", "d", "du", "des", "la", "le", "l", "les"])

// "Contrôle <X>" course names (management control, quality, automation…).
const CONTROLE_COURSES = new Set([
  "gestion",
  "qualite",
  "interne",
  "financier",
  "budgetaire",
  "commande",
  "processus",
  "acces",
  "automatique",
  "industriel",
])

// "Évaluation <qualifier>" phrases that are exams.
const EVALUATION_QUALIFIERS = new Set([
  "finale",
  "final",
  "ecrite",
  "orale",
  "continue",
  "sommative",
  "notee",
  "terminale",
])

// "Évaluation de <X>" course names.
const EVALUATION_COURSES = new Set([
  "projet",
  "projets",
  "risques",
  "entreprise",
  "entreprises",
  "politiques",
  "performance",
  "performances",
  "actifs",
])

// Words that make a following "oral" an exam: "Épreuve orale".
const ORAL_EXAM_PREFIXES = new Set(["epreuve", "epreuves", "examen", "passage"])

// U+0300–U+036F, the combining diacritical marks NFD splits accents into.
const COMBINING_MARKS = new RegExp("[\\u0300-\\u036f]", "g")

/** Lower-cases and strips diacritics: "Contrôle" → "controle". */
export function foldText(text: string): string {
  return text.normalize("NFD").replace(COMBINING_MARKS, "").toLowerCase()
}

function nextContentWord(words: readonly string[], index: number) {
  for (let next = index + 1; next < words.length; next += 1) {
    const word = words[next]
    if (word !== undefined && !LINKING_WORDS.has(word)) return word
  }
  return undefined
}

function isControleExam(words: readonly string[], index: number): boolean {
  const next = nextContentWord(words, index)
  return next === undefined || !CONTROLE_COURSES.has(next)
}

function isEvaluationExam(words: readonly string[], index: number): boolean {
  const next = nextContentWord(words, index)
  if (next === undefined || EVALUATION_QUALIFIERS.has(next)) return true
  // "Évaluation de maths" is a test of a subject; "Évaluation des
  // enseignements" and "Évaluation financière" are not.
  const linked = words[index + 1]
  return (
    (linked === "de" || linked === "d" || linked === "du") &&
    !EVALUATION_COURSES.has(next)
  )
}

function isOralExam(words: readonly string[], index: number): boolean {
  if (index === 0) return true
  const previous = words[index - 1]
  return previous !== undefined && ORAL_EXAM_PREFIXES.has(previous)
}

/** True when `text` reads as an exam (see the rules above). */
export function hasExamKeyword(text: string | undefined): boolean {
  if (text === undefined || text.length === 0) return false
  const words = foldText(text)
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length > 0)
  return words.some(
    (word, index) =>
      EXAM_WORDS.has(word) ||
      NUMBERED_TEST.test(word) ||
      (CONTROLE.has(word) && isControleExam(words, index)) ||
      (EVALUATION.has(word) && isEvaluationExam(words, index)) ||
      (ORAL.has(word) && isOralExam(words, index)),
  )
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
