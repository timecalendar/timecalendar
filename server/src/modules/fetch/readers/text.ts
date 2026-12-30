/** Small text tools that every school reader shares. */

// eslint-disable-next-line no-control-regex
const NON_ASCII = /[^\x00-\x7f]/
const COMBINING_MARKS = /[\u0300-\u036f]/g

/** Lower case, without accents, to compare words. */
export const fold = (text: string): string => {
  if (!text) return ""
  const lower = text.toLowerCase()
  return NON_ASCII.test(lower)
    ? lower.normalize("NFD").replace(COMBINING_MARKS, "")
    : lower
}

/** One space between words, none around. */
export const squeeze = (text: string): string =>
  text ? text.replace(/\s+/g, " ").trim() : ""

/** The lines of a text that hold something, squeezed. */
export const linesOf = (text: string): string[] =>
  text.split("\n").map(squeeze).filter(Boolean)

export const unique = <T>(values: T[]): T[] => [...new Set(values)]

// Capital and small letters of the names of people, accents included. To build
// a RegExp: `new RegExp(`^[${CAPITALS}]`)`.
export const CAPITALS = "A-ZÀ-ÖØ-ÞŒŸ"
export const SMALLS = "a-zß-öø-ÿœ"

/** The words of a text, to tell if two texts say the same thing. */
export const wordsOf = (text: string): string[] =>
  fold(text)
    .split(/[^a-z0-9+#]+/)
    .filter(Boolean)

// Lines about the health or the situation of one person. Some schools write
// them in the timetable, and nobody needs them to go to class. In a school of
// medicine, "Maladie de Crohn" or "Examen du malade" is the subject of the
// class: a line is only private when it speaks of a leave or of a state.
const PRIVATE_LINE =
  /arr[eê]t (?:de )?(?:maladie|travail)|cong[eé]s? (?:de |pour )?(?:maladie|maternit[eé]|paternit[eé]|parental)|\ben (?:maladie|accident du travail)\b|\bpour (?:maladie|raisons? (?:de sant[eé]|m[eé]dicales?))|\b(?:est|sont|[eé]tait) (?:malade|hospitalis)|enfant malade|\bRQTH\b|[eé]tudiante?s?.{0,25}handicap|(?<!\bpatiente?s? )en situation de handicap|^\W*(?:absen(?:ce|te?s?)\W*)?(?:malad(?:e|ie)|hospitalis[eé]e?)\W*$/i
/** "DUPONT malade" */
const PRIVATE_STATE =
  /^(?:M\.|Mme|Mr)?\s?[A-ZÀ-Þ]{2,}[^\d,;:]{0,30}\s\(?(?:malade|maladie|hospitalisée?)\)?$/

/** For notes only: in a title, "Handicap" is the subject of the class. */
export const isPrivateNote = (line: string): boolean =>
  PRIVATE_LINE.test(line) || PRIVATE_STATE.test(line)
