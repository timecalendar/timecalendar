import { foldString } from "./fold"

// Exam detection for the "Exams" smart filter. A synced event the server typed
// `exam` is an exam; otherwise the folded title and tags are scanned, word by
// word, for the French/English assessment vocabulary of French timetables.
//
// Strong words are exams on their own, optionally plural or numbered:
// exam(s), examen(s), partiel(s), galop(s), midterm(s), and the whole-word
// abbreviations DS/CC/CT ("CC2", "DS1"). "Example", "Examinateur", "DSI" and
// "accès" never match, and "temps partiel" (part-time) is not an exam.
//
// "Contrôle" and "Évaluation" also name ordinary courses ("Contrôle qualité",
// "Contrôle de gestion", "Évaluation financière"), so they are weak: an exam
// only when they are the whole title, carry or are followed by a number
// ("Contrôle 2", "Contrôle n°3"), or are followed by an assessment qualifier
// ("contrôle continu", "évaluation finale", "contrôle sur table",
// "contrôle des connaissances").

const STRONG = /^(exam|examen|partiel|galop|midterm)s?\d*$/
const ABBREVIATION = /^(ds|cc|ct)\d*$/
const WEAK = /^(controle|evaluation)s?\d*$/
const NUMBER = /^\d+$/

const QUALIFIERS: ReadonlySet<string> = new Set([
  "continu",
  "continue",
  "final",
  "finale",
  "terminal",
  "terminale",
  "ecrit",
  "ecrite",
  "oral",
  "orale",
  "intermediaire",
])

const ARTICLES: ReadonlySet<string> = new Set(["de", "des", "du", "d"])

function words(folded: string): string[] {
  return folded.split(/[^a-z0-9]+/).filter((word) => word.length > 0)
}

function isStrong(list: readonly string[], index: number): boolean {
  const word = list[index] ?? ""
  if (ABBREVIATION.test(word)) return true
  if (!STRONG.test(word)) return false
  // "temps partiel": part-time, not a midterm.
  return !(word.startsWith("partiel") && list[index - 1] === "temps")
}

function isWeakAssessment(list: readonly string[], index: number): boolean {
  const word = list[index] ?? ""
  if (!WEAK.test(word)) return false
  if (/\d$/.test(word)) return true
  if (list.every((other, at) => at === index || NUMBER.test(other))) return true
  const next = list[index + 1]
  const after = list[index + 2]
  if (next === undefined) return false
  if (NUMBER.test(next) || QUALIFIERS.has(next)) return true
  if (next === "n" && after !== undefined && NUMBER.test(after)) return true
  if (next === "sur" && after === "table") return true
  return ARTICLES.has(next) && after === "connaissances"
}

/** Whether free text reads as an assessment. */
export function hasExamKeyword(text: string | undefined): boolean {
  if (text === undefined) return false
  const list = words(foldString(text))
  return list.some(
    (_, index) => isStrong(list, index) || isWeakAssessment(list, index),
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
