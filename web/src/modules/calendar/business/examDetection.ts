import { normalizeSubjectKey, type SubjectExamRule } from "./subjectOverrides"

// Canonical web exam detector (mirrors mobile's `exam-detection.ts` verbatim):
// resolves tri-state local overrides (occurrence > subject > auto) so manual
// exam marking and false-positive dismissal agree across grid, agenda, search,
// and the sidebar exam countdown.

export type ExamOverrides = {
  forcedUids: string[]
  dismissedUids: string[]
  forcedSubjects: string[]
  dismissedSubjects: string[]
}

export type ExamOverridesLookup = {
  forcedUids: ReadonlySet<string>
  dismissedUids: ReadonlySet<string>
  forcedSubjects: ReadonlySet<string>
  dismissedSubjects: ReadonlySet<string>
}

export const EMPTY_EXAM_OVERRIDES: ExamOverrides = Object.freeze({
  forcedUids: [],
  dismissedUids: [],
  forcedSubjects: [],
  dismissedSubjects: [],
}) as ExamOverrides

export function toExamOverridesLookup(
  overrides: ExamOverrides | ExamOverridesLookup,
): ExamOverridesLookup {
  if (overrides.forcedUids instanceof Set) {
    return overrides as ExamOverridesLookup
  }
  const raw = overrides as ExamOverrides
  return {
    forcedUids: new Set(raw.forcedUids),
    dismissedUids: new Set(raw.dismissedUids),
    forcedSubjects: new Set(raw.forcedSubjects),
    dismissedSubjects: new Set(raw.dismissedSubjects),
  }
}

export function getSubjectExamRule(
  overrides: ExamOverrides,
  rawTitleOrKey: string | undefined,
): SubjectExamRule {
  const key = normalizeSubjectKey(rawTitleOrKey)
  if (!key) return "auto"
  if (overrides.forcedSubjects.includes(key)) return "forced"
  if (overrides.dismissedSubjects.includes(key)) return "dismissed"
  return "auto"
}

const COMBINING_FIRST = 0x0300
const COMBINING_LAST = 0x036f
const LIGATURES: Readonly<Record<string, string>> = { œ: "oe", æ: "ae" }

/** Lower-cases and strips diacritics: "Contrôle" → "controle". */
export function foldExamText(text: string): string {
  let folded = ""
  for (const char of text.toLowerCase().normalize("NFD")) {
    const code = char.codePointAt(0) ?? 0
    if (code >= COMBINING_FIRST && code <= COMBINING_LAST) continue
    folded += LIGATURES[char] ?? char
  }
  return folded
}

function words(text: string): string[] {
  return foldExamText(text)
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length > 0)
}

const STRONG = /^(exam|examen|partiel|galop|soutenance|midterm)s?\d*$/
const NUMBERED_ABBREVIATION = /^(ds|cc)\d+$/
const NUMBER = /^\d+$/
const CONTROLE = /^controles?\d*$/
const EVALUATION = /^evaluations?\d*$/
const EPREUVE = /^epreuves?$/

const CONTROLE_QUALIFIERS: ReadonlySet<string> = new Set([
  "continu",
  "continus",
  "terminal",
  "terminaux",
  "final",
  "finaux",
  "ecrit",
  "ecrits",
])
const EVALUATION_QUALIFIERS: ReadonlySet<string> = new Set([
  "finale",
  "finales",
  "ecrite",
  "ecrites",
  "orale",
  "orales",
])
const EPREUVE_QUALIFIERS: ReadonlySet<string> = new Set([
  "ecrite",
  "ecrites",
  "orale",
  "orales",
  "finale",
  "finales",
])

const PREPARATION = /^(preparation|correction|revision)s?$/
const LINKING_WORDS: ReadonlySet<string> = new Set([
  "a",
  "au",
  "aux",
  "d",
  "de",
  "des",
  "du",
  "l",
  "la",
  "le",
  "les",
  "pour",
])

function isNumbered(list: readonly string[], index: number): boolean {
  const next = list[index + 1]
  if (next !== undefined && NUMBER.test(next)) return true
  const after = list[index + 2]
  return next === "n" && after !== undefined && NUMBER.test(after)
}

function hasAssessmentTail(
  list: readonly string[],
  index: number,
  qualifiers: ReadonlySet<string>,
): boolean {
  if (/\d$/.test(list[index] ?? "")) return true
  if (list.every((word, at) => at === index || NUMBER.test(word))) return true
  if (isNumbered(list, index)) return true
  const next = list[index + 1]
  if (next !== undefined && qualifiers.has(next)) return true
  return (
    (next === "des" || next === "de" || next === "d") &&
    list[index + 2] === "connaissances"
  )
}

function isAssessmentAt(list: readonly string[], index: number): boolean {
  const word = list[index] ?? ""
  if (STRONG.test(word)) {
    return !(word.startsWith("partiel") && list[index - 1] === "temps")
  }
  if (NUMBERED_ABBREVIATION.test(word)) return true
  if (word === "ds") return index === 0 || isNumbered(list, index)
  if (word === "cc") return isNumbered(list, index)
  if (CONTROLE.test(word)) {
    if (list[index + 1] === "sur" && list[index + 2] === "table") return true
    return hasAssessmentTail(list, index, CONTROLE_QUALIFIERS)
  }
  if (EVALUATION.test(word)) {
    return hasAssessmentTail(list, index, EVALUATION_QUALIFIERS)
  }
  if (EPREUVE.test(word)) {
    const next = list[index + 1]
    return next !== undefined && EPREUVE_QUALIFIERS.has(next)
  }
  return false
}

function isAboutTheExam(list: readonly string[], index: number): boolean {
  let at = index - 1
  while (at >= 0 && LINKING_WORDS.has(list[at] ?? "")) at -= 1
  return at >= 0 && PREPARATION.test(list[at] ?? "")
}

export function findExamKeyword(
  text: string | null | undefined,
): string | undefined {
  if (!text) return undefined
  const list = words(text)
  const index = list.findIndex(
    (_, at) => isAssessmentAt(list, at) && !isAboutTheExam(list, at),
  )
  return index === -1 ? undefined : list[index]
}

export function hasExamKeyword(text: string | null | undefined): boolean {
  return findExamKeyword(text) !== undefined
}

export type ExamResolutionSource =
  | "manual-occurrence"
  | "dismissed-occurrence"
  | "manual-subject"
  | "dismissed-subject"
  | "server-type"
  | "keyword"
  | "none"

export type ExamResolution = {
  isExam: boolean
  source: ExamResolutionSource
  autoDetected: boolean
  isOverridden: boolean
  matchedKeyword?: string
}

export type ExamSignals = {
  uid?: string
  type?: string | null
  title: string | null | undefined
  originalTitle?: string | null
  tags: readonly string[]
}

/**
 * Resolves effective exam status in priority order:
 *   1. Occurrence override (`uid`)
 *   2. Subject override (`normalizedTitle`)
 *   3. Automatic detection (server `type === "exam"`, then keywords)
 */
export function resolveExamStatus(
  { uid, type, title, originalTitle, tags }: ExamSignals,
  overrides?: ExamOverrides | ExamOverridesLookup,
): ExamResolution {
  const byServerType = type?.trim().toLowerCase() === "exam"
  let matchedKeyword: string | undefined
  if (!byServerType) {
    matchedKeyword =
      findExamKeyword(title) ??
      findExamKeyword(originalTitle) ??
      tags.map((tag) => findExamKeyword(tag)).find((word) => word !== undefined)
  }
  const autoDetected = byServerType || matchedKeyword !== undefined

  if (overrides) {
    const lookup = toExamOverridesLookup(overrides)
    const cleanUid = uid?.trim()
    if (cleanUid) {
      if (lookup.forcedUids.has(cleanUid)) {
        return {
          isExam: true,
          source: "manual-occurrence",
          autoDetected,
          isOverridden: true,
          ...(matchedKeyword ? { matchedKeyword } : {}),
        }
      }
      if (lookup.dismissedUids.has(cleanUid)) {
        return {
          isExam: false,
          source: "dismissed-occurrence",
          autoDetected,
          isOverridden: true,
          ...(matchedKeyword ? { matchedKeyword } : {}),
        }
      }
    }

    const feedTitle = originalTitle ?? title ?? undefined
    const subjectKey = normalizeSubjectKey(feedTitle)
    if (subjectKey) {
      if (lookup.forcedSubjects.has(subjectKey)) {
        return {
          isExam: true,
          source: "manual-subject",
          autoDetected,
          isOverridden: true,
          ...(matchedKeyword ? { matchedKeyword } : {}),
        }
      }
      if (lookup.dismissedSubjects.has(subjectKey)) {
        return {
          isExam: false,
          source: "dismissed-subject",
          autoDetected,
          isOverridden: true,
          ...(matchedKeyword ? { matchedKeyword } : {}),
        }
      }
    }
  }

  if (byServerType) {
    return {
      isExam: true,
      source: "server-type",
      autoDetected: true,
      isOverridden: false,
    }
  }
  if (matchedKeyword) {
    return {
      isExam: true,
      source: "keyword",
      autoDetected: true,
      isOverridden: false,
      matchedKeyword,
    }
  }
  return {
    isExam: false,
    source: "none",
    autoDetected: false,
    isOverridden: false,
  }
}
