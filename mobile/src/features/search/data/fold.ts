// Accent- and case-insensitive text folding for the offline search engine.
//
// Diacritics are stripped with NFD decomposition + the Combining Diacritical
// Marks block (U+0300–U+036F), the same Hermes-safe range the school search
// uses (no \p{Diacritic} property escape). Folding is done one source code
// point at a time so every folded character remembers the source span it came
// from: a match found in folded text maps back to an exact highlight range in
// the text the user sees, even when folding changes the length ("œ" → "oe", a
// decomposed "e" + U+0301 → "e").

// The Combining Diacritical Marks block, by code point: a literal range of
// combining marks in a regex is invisible in review.
const COMBINING_FIRST = 0x0300
const COMBINING_LAST = 0x036f
const COMBINING_MARKS_REGEX = new RegExp(
  `[\\u0${COMBINING_FIRST.toString(16)}-\\u0${COMBINING_LAST.toString(16)}]`,
  "g",
)

function stripCombiningMarks(value: string): string {
  return value.replace(COMBINING_MARKS_REGEX, "")
}

// Ligatures and typographic variants French timetables actually contain.
const SPECIAL_FOLDS: Readonly<Record<string, string>> = {
  œ: "oe",
  æ: "ae",
  ß: "ss",
  [String.fromCodePoint(0x2019)]: "'", // right single quotation mark
  [String.fromCodePoint(0x2018)]: "'", // left single quotation mark
  [String.fromCodePoint(0x00a0)]: " ", // no-break space
}

const SPECIAL_FOLDS_REGEX = /[œæß\u2018\u2019\u00a0]/g

function isAsciiOnly(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    if (value.charCodeAt(index) >= 0x80) return false
  }
  return true
}

/** A half-open `[start, end)` range of UTF-16 offsets into a source string. */
export interface TextRange {
  start: number
  end: number
}

export interface FoldedText {
  /** The folded string: lowercase, no diacritics. */
  text: string
  /** Source offset where folded unit `i` starts. */
  starts: readonly number[]
  /** Source offset (exclusive) where folded unit `i` ends. */
  ends: readonly number[]
}

function foldCodePoint(char: string): string {
  const lower = char.toLowerCase()
  const special = SPECIAL_FOLDS[lower]
  if (special !== undefined) return special
  return stripCombiningMarks(lower.normalize("NFD"))
}

/** Fold a string without tracking offsets (queries, index storage, keyword tests). */
export function foldString(source: string): string {
  if (source.length === 0) return ""
  if (isAsciiOnly(source)) return source.toLowerCase()
  return stripCombiningMarks(
    source
      .toLowerCase()
      .replace(SPECIAL_FOLDS_REGEX, (char) => SPECIAL_FOLDS[char] ?? char)
      .normalize("NFD"),
  )
}

/** Fold `source`, keeping a per-unit map back to source offsets. */
export function foldText(source: string): FoldedText {
  const length = source.length
  if (length === 0) return { text: "", starts: [], ends: [] }
  if (isAsciiOnly(source)) {
    const starts: number[] = []
    const ends: number[] = []
    for (let index = 0; index < length; index += 1) {
      starts.push(index)
      ends.push(index + 1)
    }
    return { text: source.toLowerCase(), starts, ends }
  }
  let text = ""
  const starts: number[] = []
  const ends: number[] = []
  let offset = 0
  while (offset < length) {
    const code = source.charCodeAt(offset)
    if (code < 0x80) {
      text +=
        code >= 65 && code <= 90
          ? String.fromCharCode(code + 32)
          : source[offset]!
      starts.push(offset)
      ends.push(offset + 1)
      offset += 1
      continue
    }
    const codePoint = source.codePointAt(offset)!
    const charLength = codePoint > 0xffff ? 2 : 1
    const char = source.slice(offset, offset + charLength)
    const folded = foldCodePoint(char)
    const end = offset + charLength
    if (folded.length === 0) {
      // A dropped combining mark belongs to the character it decorates: grow
      // that character's span over it, so a highlight never ends between a
      // base letter and its accent (a split cluster renders as two glyphs).
      for (
        let unit = ends.length - 1;
        unit >= 0 && ends[unit] === offset;
        unit -= 1
      ) {
        ends[unit] = end
      }
    } else {
      for (let unit = 0; unit < folded.length; unit += 1) {
        starts.push(offset)
        ends.push(end)
      }
      text += folded
    }
    offset = end
  }
  return { text, starts, ends }
}

/** Map a `[start, end)` range of folded offsets back onto the source. */
export function sourceRange(
  folded: FoldedText,
  start: number,
  end: number,
): TextRange {
  return { start: folded.starts[start] ?? 0, end: folded.ends[end - 1] ?? 0 }
}

/**
 * Sort and merge overlapping or touching ranges so a renderer can walk them
 * left to right without double-wrapping a character.
 */
export function mergeRanges(ranges: readonly TextRange[]): TextRange[] {
  const sorted = ranges
    .filter((range) => range.end > range.start)
    .sort((left, right) => left.start - right.start || right.end - left.end)
  const merged: TextRange[] = []
  for (const range of sorted) {
    const last = merged[merged.length - 1]
    if (last !== undefined && range.start <= last.end) {
      last.end = Math.max(last.end, range.end)
    } else {
      merged.push({ ...range })
    }
  }
  return merged
}

/** Split a raw query into distinct folded tokens (AND semantics). */
export function queryTokens(raw: string): string[] {
  const tokens = foldString(raw)
    .split(/\s+/)
    .filter((token) => token.length > 0)
  return [...new Set(tokens)]
}
