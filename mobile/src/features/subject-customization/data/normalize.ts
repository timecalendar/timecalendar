// The identity of a subject: the course title as the feed spells it, folded so
// the cosmetic drift university feeds produce between two exports (a trailing
// space, a doubled space, a case change, an accent stored decomposed) still
// lands on the same key — while two genuinely different codes ("…_GR1_…" and
// "…_GR2_…") stay two subjects. The key never guesses beyond that.
//
// Why a title key at all (and not an event uid): calendar_events is dropped and
// replaced on every sync, and one title covers every occurrence of a recurring
// course. See the `subjectOverrides` table comment in src/db/schema.ts.
//
// Pure and total: an empty or whitespace-only title folds to "", which callers
// treat as "not customizable". `\s` already covers the no-break space (U+00A0)
// and the other Unicode spaces exports leave behind; the invisible
// zero-width characters (U+200B, U+200C, U+2060, U+FEFF) are not whitespace to
// the regex engine, so they are dropped first. U+200D (the joiner inside emoji
// sequences) is kept.
const ZERO_WIDTH = /[\u200B\u200C\u2060\uFEFF]/gu

export function normalizeSubjectKey(rawTitle: string | undefined): string {
  if (rawTitle === undefined) return ""
  return rawTitle
    .normalize("NFC")
    .replace(ZERO_WIDTH, "")
    .replace(/\s+/gu, " ")
    .trim()
    .toLowerCase()
}
