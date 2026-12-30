// The identity of a subject: the course title as the feed spells it, folded so
// the cosmetic drift between two exports (a trailing or doubled space, a case
// change, an accent stored decomposed) lands on the same key, while two
// different codes ("…_GR1_…" and "…_GR2_…") stay two subjects. Students' saved
// customizations are stored under this key: changing it would lose them.
//
// `\s` covers the no-break space and the other Unicode spaces. The invisible
// zero-width characters are not whitespace, so they are dropped first. U+200D,
// the joiner inside emoji sequences, is kept.
const ZERO_WIDTH = /[\u200B\u200C\u2060\uFEFF]/gu

declare const subjectKey: unique symbol

/**
 * A key as `normalizeSubjectKey` made it, or as it was stored. It is not a
 * title: computing the key of a key can give the key of another subject.
 */
export type SubjectKey = string & { readonly [subjectKey]: true }

const SUBJECT_KEY_CACHE_MAX = 2048
const SUBJECT_KEY_CACHE_MAX_LENGTH = 512
const subjectKeyCache = new Map<string, SubjectKey>()

/** The key of a course title; "" when the title is missing or blank. */
export function normalizeSubjectKey(rawTitle: string | undefined): SubjectKey {
  if (rawTitle === undefined || rawTitle.length === 0) return "" as SubjectKey
  const cacheable = rawTitle.length <= SUBJECT_KEY_CACHE_MAX_LENGTH
  if (cacheable) {
    const cached = subjectKeyCache.get(rawTitle)
    if (cached !== undefined) return cached
  }
  const key = rawTitle
    .normalize("NFC")
    .replace(ZERO_WIDTH, "")
    .replace(/\s+/gu, " ")
    .trim()
    .toLowerCase() as SubjectKey
  if (cacheable) {
    if (subjectKeyCache.size >= SUBJECT_KEY_CACHE_MAX) {
      const oldest = subjectKeyCache.keys().next()
      if (!oldest.done) subjectKeyCache.delete(oldest.value)
    }
    subjectKeyCache.set(rawTitle, key)
  }
  return key
}
