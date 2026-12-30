import type { SchoolListItem } from "./types"

// Accent-insensitive name-or-code school search — the pure data/ logic the
// school screen filters through (90% logic gate). Mirrors the Flutter
// `stringIncludes`: lowercase, strip diacritics, strip spaces/hyphens, then
// substring-match the needle against the normalized name OR code.
//
// Diacritics are stripped with NFD decomposition + a combining-marks range strip
// (U+0300–U+036F, the Unicode "Combining Diacritical Marks" block) rather than a
// \p{Diacritic} property escape: Hermes (RN 0.85.3 / SDK 56) has known gaps in
// RegExp Unicode property escapes (facebook/react-native#29807), so the explicit
// range is the safe, dependency-free equivalent for Latin accents. No new dep.
const COMBINING_MARKS_REGEX = new RegExp("[\\u0300-\\u036f]", "g")

function isAsciiOnly(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    if (value.charCodeAt(index) >= 0x80) return false
  }
  return true
}

export function normalize(s: string): string {
  if (s.length === 0) return ""
  if (isAsciiOnly(s)) return s.toLowerCase().replace(/[\s-]/g, "")
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(COMBINING_MARKS_REGEX, "")
    .replace(/[\s-]/g, "")
}

export interface IndexedSchool {
  school: SchoolListItem
  name: string
  code: string
}

const SCHOOL_INDEX_CACHE = new WeakMap<
  readonly SchoolListItem[],
  IndexedSchool[]
>()

/** Pre-normalize each school's name and code once per list identity. */
export function indexSchools(
  schools: readonly SchoolListItem[],
): IndexedSchool[] {
  const cached = SCHOOL_INDEX_CACHE.get(schools)
  if (cached !== undefined) return cached
  const indexed = schools.map((school) => ({
    school,
    name: normalize(school.name),
    code: normalize(school.code),
  }))
  SCHOOL_INDEX_CACHE.set(schools, indexed)
  return indexed
}

/** Filter a pre-normalized school index, normalizing `needle` once per keystroke. */
export function filterIndexedSchools(
  indexed: readonly IndexedSchool[],
  needle: string,
): SchoolListItem[] {
  const normalized = normalize(needle)
  if (normalized.length === 0) return indexed.map((entry) => entry.school)
  const matches: SchoolListItem[] = []
  for (const entry of indexed) {
    if (entry.name.includes(normalized) || entry.code.includes(normalized)) {
      matches.push(entry.school)
    }
  }
  return matches
}

export function schoolMatches(needle: string, school: SchoolListItem): boolean {
  const n = normalize(needle)
  if (n.length === 0) return true
  return (
    normalize(school.name).includes(n) || normalize(school.code).includes(n)
  )
}
