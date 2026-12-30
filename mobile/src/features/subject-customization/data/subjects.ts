import { normalizeSubjectKey } from "@timecalendar/client-core/subjects"

import { toSubjectOverrideMap } from "./apply"
import type { SubjectOverride } from "./types"

// The Subjects manager's model: every course detected in calendar_events,
// merged with the student's overrides. Pure so the grouping, ordering and
// search rules are unit-tested without SQLite.

/** One (title, color) group as the SQL read returns it. */
export interface SubjectOccurrenceRow {
  title: string
  color: string
  occurrences: number
}

export interface SubjectEntry {
  key: string
  /** The most frequent feed spelling of the title. */
  rawTitle: string
  /** The most frequent feed color; undefined for a course no longer synced. */
  feedColor: string | undefined
  occurrences: number
  override: SubjectOverride | undefined
  /** Effective name, emoji, color and note, as the manager lists them. */
  title: string
  color: string | undefined
  emoji: string | undefined
  note: string | undefined
  customized: boolean
}

// A tie goes to the smaller string, so the shown spelling and color never
// depend on the order SQLite happens to return the GROUP BY rows in.
function mostFrequent(counts: ReadonlyMap<string, number>): string | undefined {
  let best: string | undefined
  let bestCount = -1
  for (const [value, count] of counts) {
    if (
      count > bestCount ||
      (count === bestCount && best !== undefined && value < best)
    ) {
      best = value
      bestCount = count
    }
  }
  return best
}

function increment(counts: Map<string, number>, value: string, by: number) {
  counts.set(value, (counts.get(value) ?? 0) + by)
}

const collator = new Intl.Collator(["fr", "en"], {
  sensitivity: "base",
  numeric: true,
})

/**
 * Group the feed rows by normalized key, merge the overrides (an override
 * whose course left the feed is still listed, so it can be reset), and order
 * customized subjects first, then alphabetically by effective name.
 */
export function buildSubjectList(
  rows: readonly SubjectOccurrenceRow[],
  overrides: readonly SubjectOverride[],
): SubjectEntry[] {
  const groups = new Map<
    string,
    { titles: Map<string, number>; colors: Map<string, number>; total: number }
  >()
  for (const row of rows) {
    const key = normalizeSubjectKey(row.title)
    if (key === "") continue
    let group = groups.get(key)
    if (group === undefined) {
      group = { titles: new Map(), colors: new Map(), total: 0 }
      groups.set(key, group)
    }
    increment(group.titles, row.title.trim(), row.occurrences)
    increment(group.colors, row.color, row.occurrences)
    group.total += row.occurrences
  }

  // An override that degraded to nothing on read is not a customization: the
  // course lists under its feed name, and its editor starts empty (a Save then
  // replaces the stored row, a clear deletes it).
  const byKey = toSubjectOverrideMap(overrides)
  const keys = new Set([...groups.keys(), ...byKey.keys()])

  const entries: SubjectEntry[] = []
  for (const key of keys) {
    const group = groups.get(key)
    const override = byKey.get(key)
    const rawTitle =
      (group && mostFrequent(group.titles)) ?? override?.rawTitle ?? key
    const feedColor = group && mostFrequent(group.colors)
    entries.push({
      key,
      rawTitle,
      feedColor,
      occurrences: group?.total ?? 0,
      override,
      title: override?.customTitle ?? rawTitle,
      color: override?.customColor ?? feedColor,
      emoji: override?.emoji,
      note: override?.note,
      customized: override !== undefined,
    })
  }

  return entries.sort(
    (a, b) =>
      Number(b.customized) - Number(a.customized) ||
      collator.compare(a.title, b.title) ||
      collator.compare(a.rawTitle, b.rawTitle),
  )
}

const foldedEntryCache = new WeakMap<SubjectEntry, string>()
const foldedListCache = new WeakMap<
  readonly SubjectEntry[],
  readonly string[]
>()

function foldedTextOf(entry: SubjectEntry): string {
  let text = foldedEntryCache.get(entry)
  if (text === undefined) {
    text = searchText(entry)
    foldedEntryCache.set(entry, text)
  }
  return text
}

function foldedTextsOf(entries: readonly SubjectEntry[]): readonly string[] {
  let texts = foldedListCache.get(entries)
  if (texts === undefined || texts.length !== entries.length) {
    texts = entries.map(foldedTextOf)
    foldedListCache.set(entries, texts)
  }
  return texts
}

/** Case- and accent-insensitive search over name, feed code and note. */
export function filterSubjects(
  entries: readonly SubjectEntry[],
  query: string,
): SubjectEntry[] {
  const needle = foldForSearch(query)
  if (needle === "") return [...entries]
  const folded = foldedTextsOf(entries)
  const matches: SubjectEntry[] = []
  for (let i = 0; i < entries.length; i += 1) {
    if (matchesFolded(folded[i]!, needle)) matches.push(entries[i]!)
  }
  return matches
}

function searchText(entry: SubjectEntry): string {
  return foldForSearch(`${entry.title}\n${entry.rawTitle}\n${entry.note ?? ""}`)
}

// A substring test on one folded string (not an array lookup).
function matchesFolded(haystack: string, needle: string): boolean {
  return haystack.includes(needle)
}

// The Combining Diacritical Marks block NFD splits accents into, stripped by
// code point — no `\p{…}` property escape (Hermes lacks some; the
// tools/eslint-rules source contract) and no invisible combining range in a
// regex class. The same Hermes-safe range as the search and school folds.
const COMBINING_FIRST = 0x0300
const COMBINING_LAST = 0x036f

function stripCombiningMarks(value: string): string {
  let stripped = ""
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0
    if (code < COMBINING_FIRST || code > COMBINING_LAST) stripped += char
  }
  return stripped
}

function foldForSearch(value: string): string {
  return stripCombiningMarks(value.normalize("NFD"))
    .toLowerCase()
    .replace(/\s+/gu, " ")
    .trim()
}
