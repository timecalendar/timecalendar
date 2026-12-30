import { normalizeSubjectKey } from "../subjects"
import {
  type ExamOverridesLookup,
  type ExamOverridesSet,
  toExamOverridesLookup,
} from "./overrides"

// Decides whether an event is an exam. The server's `type === "exam"` is
// trusted first. Schools that do not classify still name their exams, so titles
// and tag names are matched too, but only on unambiguous French and English
// patterns: a false positive marks an ordinary class as an exam.
//
// Matching runs on the whole words of a lower-cased, accent-folded copy
// ("Contrôle" and a decomposed "Contro" + U+0302 + "le" both become
// "controle"), so word boundaries never depend on \b (which treats an accented
// letter as a boundary) nor on Unicode classes (the phone's engine lacks them).
//
//   - Strong words, optionally plural or numbered: exam, examen, partiel,
//     galop, soutenance, jury, kholle, midterm ("Exam1", "Partiels",
//     "Jurys PFE", "Khôlle de maths"). Never "Example", "Examinateur",
//     "Perjury", nor "temps partiel" (part-time).
//   - DS (devoir surveillé) leading the title ("DS Maths") or numbered anywhere
//     ("Physique – DS3", "DS 2"); never "Master DS – Machine Learning", "DSI",
//     "RDS", "TD", "TP" or "Design system". CC numbered the same way ("CC2",
//     "CC 1").
//   - "Contrôle" and "Évaluation" also name ordinary courses ("Contrôle de
//     gestion", "Évaluation financière"), so they need an assessment qualifier
//     ("contrôle continu / terminal / final / écrit / oral / pratique / sur
//     table / des connaissances", "évaluation finale / terminale / continue /
//     écrite / orale / pratique / sur table / des connaissances"), a number
//     ("Contrôle 2", "Contrôle n°3"), or to be the whole title.
//   - "Épreuve" needs an assessment qualifier ("écrite / orale / finale /
//     terminale / pratique / commune / blanche / sur table"), a number
//     ("Épreuve 2", "Épreuve n°1"), or to be the whole title ("Épreuve de
//     sport" is not).
//   - "Devoir" needs "surveillé / commun / sur table" ("Devoir maison" is not).
//   - "Concours" needs "blanc" ("Concours d'éloquence" is not).
//   - Any of the above preceded by "préparation / correction / révision"
//     (with linking words: "Préparation aux examens", "Correction du DS 2",
//     "Révisions partiel") is the class about the exam, not the exam.
//   - In "Examen clinique" or "Examen neurologique", the one who is examined is
//     a patient. The exam of such a course is only known by the server type.

export const EXAM_EVENT_TYPE = "exam"

// The Combining Diacritical Marks block, by code point (a literal range of
// combining marks in a regex is invisible in review).
const COMBINING_FIRST = 0x0300
const COMBINING_LAST = 0x036f

const LIGATURE_OE = 0x0153
const LIGATURE_AE = 0x00e6

/** Lower-cases and strips diacritics: "Contrôle" → "controle". */
export function foldExamText(text: string): string {
  let isAscii = true
  for (let i = 0; i < text.length; i += 1) {
    if (text.charCodeAt(i) >= 0x80) {
      isAscii = false
      break
    }
  }
  if (isAscii) return text.toLowerCase()

  const normalized = text.toLowerCase().normalize("NFD")
  let folded = ""
  let start = 0
  for (let i = 0; i < normalized.length; i += 1) {
    const code = normalized.charCodeAt(i)
    if (code >= COMBINING_FIRST && code <= COMBINING_LAST) {
      if (i > start) folded += normalized.slice(start, i)
      start = i + 1
    } else if (code === LIGATURE_OE) {
      if (i > start) folded += normalized.slice(start, i)
      folded += "oe"
      start = i + 1
    } else if (code === LIGATURE_AE) {
      if (i > start) folded += normalized.slice(start, i)
      folded += "ae"
      start = i + 1
    }
  }
  if (start === 0) return normalized
  return start < normalized.length ? folded + normalized.slice(start) : folded
}

function words(text: string): string[] {
  return foldExamText(text)
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length > 0)
}

const STRONG =
  /^(exam|examen|partiel|galop|soutenance|jury|kholle|midterm)s?\d*$/
const NUMBERED_ABBREVIATION = /^(ds|cc)\d+$/
const NUMBER = /^\d+$/
const CONTROLE = /^controles?\d*$/
const EVALUATION = /^evaluations?\d*$/
const EPREUVE = /^epreuves?\d*$/
const DEVOIR = /^devoirs?$/
const CONCOURS = /^concours$/

const CONTROLE_QUALIFIERS: ReadonlySet<string> = new Set([
  "continu",
  "continus",
  "terminal",
  "terminaux",
  "final",
  "finaux",
  "ecrit",
  "ecrits",
  "oral",
  "oraux",
  "pratique",
  "pratiques",
])
const EVALUATION_QUALIFIERS: ReadonlySet<string> = new Set([
  "finale",
  "finales",
  "terminale",
  "terminales",
  "continue",
  "continues",
  "ecrite",
  "ecrites",
  "orale",
  "orales",
  "pratique",
  "pratiques",
])
const EPREUVE_QUALIFIERS: ReadonlySet<string> = new Set([
  "ecrite",
  "ecrites",
  "orale",
  "orales",
  "finale",
  "finales",
  "terminale",
  "terminales",
  "pratique",
  "pratiques",
  "commune",
  "communes",
  "blanche",
  "blanches",
])
const DEVOIR_QUALIFIERS: ReadonlySet<string> = new Set([
  "surveille",
  "surveilles",
  "commun",
  "communs",
])
const CONCOURS_QUALIFIERS: ReadonlySet<string> = new Set(["blanc", "blancs"])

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
  // "n°3" folds to the words "n", "3".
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

function isSurTable(list: readonly string[], index: number): boolean {
  return list[index + 1] === "sur" && list[index + 2] === "table"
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
    if (isSurTable(list, index)) return true
    return hasAssessmentTail(list, index, CONTROLE_QUALIFIERS)
  }
  if (EVALUATION.test(word)) {
    if (isSurTable(list, index)) return true
    return hasAssessmentTail(list, index, EVALUATION_QUALIFIERS)
  }
  if (EPREUVE.test(word)) {
    if (isSurTable(list, index)) return true
    return hasAssessmentTail(list, index, EPREUVE_QUALIFIERS)
  }
  if (DEVOIR.test(word)) {
    if (isSurTable(list, index)) return true
    const next = list[index + 1]
    return next !== undefined && DEVOIR_QUALIFIERS.has(next)
  }
  if (CONCOURS.test(word)) {
    const next = list[index + 1]
    return next !== undefined && CONCOURS_QUALIFIERS.has(next)
  }
  return false
}

/** "Préparation aux examens": the match is the subject of a prep class. */
function isAboutTheExam(list: readonly string[], index: number): boolean {
  let at = index - 1
  while (at >= 0 && LINKING_WORDS.has(list[at] ?? "")) at -= 1
  return at >= 0 && PREPARATION.test(list[at] ?? "")
}

const PATIENT =
  /^(patient|patiente|malade|nourrisson|enfant|sein|femme enceinte|nouveau ne)s?( |$)/

/** "Examen clinique du patient": a gesture of medicine. */
function isExamOfAPatient(list: readonly string[], index: number): boolean {
  if (!/^examens?$/.test(list[index] ?? "")) return false
  const next = list[index + 1] ?? ""
  if (/^(clinique|neurologique)s?$/.test(next)) {
    // "Examens cliniques objectifs structurés", "Examen clinique de l'agir".
    const about = list.slice(index + 2).find((word) => !LINKING_WORDS.has(word))
    return !/^(objectifs?|agir)$/.test(about ?? "")
  }
  const isPhysical = /^physiques?$/.test(next)
  if (
    isPhysical &&
    list.slice(0, index).some((word) => word === "interrogatoire")
  )
    return true
  let at = index + (isPhysical ? 2 : 1)
  const start = at
  while (LINKING_WORDS.has(list[at] ?? "")) at += 1
  return at > start && PATIENT.test(list.slice(at, at + 2).join(" "))
}

const KEYWORD_CACHE_MAX = 2048
const KEYWORD_CACHE_MAX_LENGTH = 512
const keywordCache = new Map<string, string | undefined>()

/** Returns the matched exam keyword token when free text reads as an exam. */
export function findExamKeyword(
  text: string | null | undefined,
): string | undefined {
  if (text === null || text === undefined || text.length === 0) return undefined
  if (text.length <= KEYWORD_CACHE_MAX_LENGTH && keywordCache.has(text)) {
    return keywordCache.get(text)
  }
  const list = words(text)
  const index = list.findIndex(
    (_, at) =>
      isAssessmentAt(list, at) &&
      !isAboutTheExam(list, at) &&
      !isExamOfAPatient(list, at),
  )
  const result = index === -1 ? undefined : list[index]
  if (text.length <= KEYWORD_CACHE_MAX_LENGTH) {
    if (keywordCache.size >= KEYWORD_CACHE_MAX) {
      const oldest = keywordCache.keys().next()
      if (!oldest.done) keywordCache.delete(oldest.value)
    }
    keywordCache.set(text, result)
  }
  return result
}

/** Whether free text (a title or a tag name) reads as an exam. */
export function hasExamKeyword(text: string | null | undefined): boolean {
  return findExamKeyword(text) !== undefined
}

/** Whether a server `calendar_events.type` marks an exam. */
export function isExamType(type: string | null | undefined): boolean {
  return type?.trim().toLowerCase() === EXAM_EVENT_TYPE
}

export type ExamResolutionSource =
  | "manual-occurrence"
  | "dismissed-occurrence"
  | "manual-subject"
  | "dismissed-subject"
  | "server-type"
  | "keyword"
  | "none"

export interface ExamResolution {
  isExam: boolean
  source: ExamResolutionSource
  /** True when automatic detection alone (server type or keyword) matches. */
  autoDetected: boolean
  /** True when a user override (occurrence or subject) is actively applied. */
  isOverridden: boolean
  /** The matched keyword token when automatic detection matched a keyword. */
  matchedKeyword?: string | undefined
}

export interface ExamSignals {
  /** Event uid, when evaluating occurrence-level local overrides. */
  uid?: string | undefined
  /** Event origin; subject-level exam rules apply only to synced events. */
  source?: "synced" | "personal" | undefined
  /** The server type, when known (synced events only). */
  type?: string | null | undefined
  title: string | null | undefined
  /** The feed title a subject override renamed away, when one did. */
  originalTitle?: string | null | undefined
  tags: readonly string[]
}

export type ExamOverridesInput = ExamOverridesSet | ExamOverridesLookup

type ArrayStamp = {
  readonly ref: readonly string[]
  readonly length: number
  readonly first: string | undefined
  readonly mid: string | undefined
  readonly last: string | undefined
}

const stampArray = (arr: readonly string[]): ArrayStamp => ({
  ref: arr,
  length: arr.length,
  first: arr[0],
  mid: arr[arr.length >> 1],
  last: arr[arr.length - 1],
})

const matchesStamp = (stamp: ArrayStamp, arr: readonly string[]): boolean =>
  stamp.ref === arr &&
  stamp.length === arr.length &&
  stamp.first === arr[0] &&
  stamp.mid === arr[arr.length >> 1] &&
  stamp.last === arr[arr.length - 1]

type CachedOverridesLookup = {
  readonly lookup: ExamOverridesLookup
  readonly forcedUids: ArrayStamp
  readonly dismissedUids: ArrayStamp
  readonly forcedSubjects: ArrayStamp
  readonly dismissedSubjects: ArrayStamp
}

const EMPTY_LOOKUP: ExamOverridesLookup = {
  forcedUids: new Set(),
  dismissedUids: new Set(),
  forcedSubjects: new Set(),
  dismissedSubjects: new Set(),
}

/**
 * Memoizes `ExamOverridesSet -> ExamOverridesLookup` by object identity while
 * stamping each backing array's reference, length, and boundary/middle elements
 * so reassignment, push/pop/splice, and small/boundary in-place edits never see
 * stale sets.
 */
const lookupCache = new WeakMap<ExamOverridesSet, CachedOverridesLookup>()

function isLookup(
  overrides: ExamOverridesInput,
): overrides is ExamOverridesLookup {
  return overrides.forcedUids instanceof Set
}

function asLookup(
  overrides: ExamOverridesInput | undefined,
): ExamOverridesLookup | undefined {
  if (overrides === undefined) return undefined
  if (isLookup(overrides)) return overrides
  const { forcedUids, dismissedUids, forcedSubjects, dismissedSubjects } =
    overrides
  if (
    forcedUids.length === 0 &&
    dismissedUids.length === 0 &&
    forcedSubjects.length === 0 &&
    dismissedSubjects.length === 0
  ) {
    return EMPTY_LOOKUP
  }
  const cached = lookupCache.get(overrides)
  if (
    cached !== undefined &&
    matchesStamp(cached.forcedUids, forcedUids) &&
    matchesStamp(cached.dismissedUids, dismissedUids) &&
    matchesStamp(cached.forcedSubjects, forcedSubjects) &&
    matchesStamp(cached.dismissedSubjects, dismissedSubjects)
  ) {
    return cached.lookup
  }
  const lookup = toExamOverridesLookup(overrides)
  lookupCache.set(overrides, {
    lookup,
    forcedUids: stampArray(forcedUids),
    dismissedUids: stampArray(dismissedUids),
    forcedSubjects: stampArray(forcedSubjects),
    dismissedSubjects: stampArray(dismissedSubjects),
  })
  return lookup
}

function findKeywordInSignals(
  title: string | null | undefined,
  originalTitle: string | null | undefined,
  tags: readonly string[],
): string | undefined {
  const inTitle = findExamKeyword(title)
  if (inTitle !== undefined) return inTitle
  if (originalTitle !== title) {
    const inOriginal = findExamKeyword(originalTitle)
    if (inOriginal !== undefined) return inOriginal
  }
  for (let i = 0; i < tags.length; i += 1) {
    const inTag = findExamKeyword(tags[i])
    if (inTag !== undefined) return inTag
  }
  return undefined
}

/**
 * Resolves an event's effective exam status in priority order:
 *   1. Occurrence override (`uid`): forced → exam, dismissed → not exam.
 *   2. Subject override (`normalizedTitle`, synced events only): forced / dismissed.
 *   3. Automatic detection: server `type === "exam"`, then title/tag keywords.
 */
export function resolveExamStatus(
  { uid, source, type, title, originalTitle, tags }: ExamSignals,
  overrides?: ExamOverridesInput,
): ExamResolution {
  const byServerType = isExamType(type)
  const matchedKeyword = byServerType
    ? undefined
    : findKeywordInSignals(title, originalTitle, tags)
  const autoDetected = byServerType || matchedKeyword !== undefined

  const lookup = asLookup(overrides)
  if (lookup !== undefined) {
    if (lookup.forcedUids.size > 0 || lookup.dismissedUids.size > 0) {
      const cleanUid = uid?.trim()
      if (cleanUid !== undefined && cleanUid.length > 0) {
        if (lookup.forcedUids.has(cleanUid)) {
          return {
            isExam: true,
            source: "manual-occurrence",
            autoDetected,
            isOverridden: true,
            matchedKeyword,
          }
        }
        if (lookup.dismissedUids.has(cleanUid)) {
          return {
            isExam: false,
            source: "dismissed-occurrence",
            autoDetected,
            isOverridden: true,
            matchedKeyword,
          }
        }
      }
    }

    if (
      source !== "personal" &&
      (lookup.forcedSubjects.size > 0 || lookup.dismissedSubjects.size > 0)
    ) {
      const feedTitle = originalTitle ?? title ?? undefined
      const subjectKey = normalizeSubjectKey(feedTitle)
      if (subjectKey.length > 0) {
        if (lookup.forcedSubjects.has(subjectKey)) {
          return {
            isExam: true,
            source: "manual-subject",
            autoDetected,
            isOverridden: true,
            matchedKeyword,
          }
        }
        if (lookup.dismissedSubjects.has(subjectKey)) {
          return {
            isExam: false,
            source: "dismissed-subject",
            autoDetected,
            isOverridden: true,
            matchedKeyword,
          }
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
  if (matchedKeyword !== undefined) {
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

/** Whether an event is an exam: overrides first, then server type, then keywords. */
export function isExamEvent(
  { uid, source, type, title, originalTitle, tags }: ExamSignals,
  overrides?: ExamOverridesInput,
): boolean {
  const lookup = asLookup(overrides)
  if (lookup !== undefined) {
    if (lookup.forcedUids.size > 0 || lookup.dismissedUids.size > 0) {
      const cleanUid = uid?.trim()
      if (cleanUid !== undefined && cleanUid.length > 0) {
        if (lookup.forcedUids.has(cleanUid)) return true
        if (lookup.dismissedUids.has(cleanUid)) return false
      }
    }
    if (
      source !== "personal" &&
      (lookup.forcedSubjects.size > 0 || lookup.dismissedSubjects.size > 0)
    ) {
      const feedTitle = originalTitle ?? title ?? undefined
      const subjectKey = normalizeSubjectKey(feedTitle)
      if (subjectKey.length > 0) {
        if (lookup.forcedSubjects.has(subjectKey)) return true
        if (lookup.dismissedSubjects.has(subjectKey)) return false
      }
    }
  }
  if (isExamType(type)) return true
  return findKeywordInSignals(title, originalTitle, tags) !== undefined
}
