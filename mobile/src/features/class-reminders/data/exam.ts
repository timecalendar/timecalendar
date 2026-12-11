import type { CalendarEvent } from "@/features/calendar/data"

// Exam detection. The server's `type === "exam"` (read from calendar_events by
// ./sources) is trusted first. Schools that don't classify still name their
// exams, so titles and tag names are matched too — but only on unambiguous
// patterns: a false positive moves a reminder an hour early and adds a
// "⚠ Exam" callout to an ordinary class, so "Contrôle de gestion", "Contrôle
// continu", "Épreuve de sport", "Préparation aux examens", "Correction du
// partiel" or "Master DS – Machine Learning" must not match.
//
// Lower-cased text; word boundaries are explicit letter/digit classes (not \b,
// which treats an accented letter as a boundary, and not \p{L}, to stay on the
// regex subset every engine we ship supports).
const LETTER = "a-z0-9à-öø-ÿœ"
const START = `(?:^|[^${LETTER}])`
const END = `(?=$|[^${LETTER}])`

/** examen / exam / partiel — unless the class is the preparation or review. */
const EXAM_WORD = new RegExp(`${START}(exams?|examens?|partiels?)${END}`, "g")
const NOT_AN_EXAM_BEFORE = new RegExp(
  `(pr[ée]paration|correction|r[ée]vision)s?[\\s'’]*` +
    `(?:(?:aux|au|à|a|de|des|du|d|l|la|le|les|pour)[\\s'’]+)*$`,
)

const UNAMBIGUOUS = [
  // "DS Maths", "DS", "DS 2", "DS1" — a devoir surveillé, not "Master DS".
  new RegExp(`^ds${END}`),
  new RegExp(`${START}ds\\s*\\d`),
  new RegExp(
    `${START}contr[ôo]les?\\s+(terminal|terminaux|final|finaux|[ée]crits?)${END}`,
  ),
  new RegExp(`${START}[ée]preuves?\\s+([ée]crites?|finales?)${END}`),
  new RegExp(`${START}(galops?|soutenances?|midterms?)${END}`),
]

export function looksLikeExam(text: string | undefined): boolean {
  if (text === undefined) return false
  const lower = text.trim().toLowerCase()
  if (UNAMBIGUOUS.some((pattern) => pattern.test(lower))) return true
  for (const match of lower.matchAll(EXAM_WORD)) {
    const before = lower.slice(
      0,
      match.index + match[0].length - match[1]!.length,
    )
    if (!NOT_AN_EXAM_BEFORE.test(before)) return true
  }
  return false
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
