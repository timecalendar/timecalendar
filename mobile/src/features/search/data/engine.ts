import { dayKey } from "@/features/calendar/data"

import type { SearchDocument, SearchField } from "./documents"
import {
  type FoldedText,
  foldText,
  mergeRanges,
  queryTokens,
  sourceRange,
  type TextRange,
} from "./fold"

// The pure offline query + ranking engine. Every token of the query must be
// found somewhere in the event (AND), accent- and case-insensitively, in its
// title (the custom name of a renamed subject, or its feed title), room,
// teachers, tags, description, subject note or checklist items. A hit's score
// sums each token's best field weight, so a title hit outranks a room hit,
// which outranks a description hit; equal scores keep calendar order.

export type SearchFilter = "upcoming" | "exams" | "withTasks" | "personal"

export type SearchFilters = Readonly<Record<SearchFilter, boolean>>

/** The chips in display order. "All" is the state with none selected. */
export const SEARCH_FILTERS: readonly SearchFilter[] = [
  "upcoming",
  "exams",
  "withTasks",
  "personal",
]

export const DEFAULT_SEARCH_FILTERS: SearchFilters = {
  upcoming: true,
  exams: false,
  withTasks: false,
  personal: false,
}

export const NO_SEARCH_FILTERS: SearchFilters = {
  upcoming: false,
  exams: false,
  withTasks: false,
  personal: false,
}

export function toggleSearchFilter(
  filters: SearchFilters,
  filter: SearchFilter,
): SearchFilters {
  return { ...filters, [filter]: !filters[filter] }
}

/** The "All" chip: no filter narrows the results. */
export function isUnfiltered(filters: SearchFilters): boolean {
  return SEARCH_FILTERS.every((filter) => !filters[filter])
}

/**
 * Whether the filters alone select a meaningful list, so an empty query still
 * shows results (a quick filter such as "Upcoming exams"). Time alone does not.
 */
export function hasContentFilter(filters: SearchFilters): boolean {
  return filters.exams || filters.withTasks || filters.personal
}

export type SearchGroup = "upcoming" | "past" | "tasks"

export interface HighlightedText {
  text: string
  ranges: readonly TextRange[]
}

export interface ChecklistMatch extends HighlightedText {
  checked: boolean
}

export interface SearchHit {
  document: SearchDocument
  score: number
  group: SearchGroup
  /** Source ranges to highlight in each matched field's display text. */
  highlights: Readonly<Partial<Record<SearchField, readonly TextRange[]>>>
  /** A short excerpt of the description around its first match. */
  descriptionSnippet: HighlightedText | undefined
  /** The checklist items that matched, in checklist order (at most 2). */
  checklistMatches: readonly ChecklistMatch[]
}

export interface SearchSection {
  group: SearchGroup
  hits: readonly SearchHit[]
}

export interface SearchResults {
  sections: readonly SearchSection[]
  total: number
}

export interface SearchRequest {
  query: string
  filters: SearchFilters
  now: Date
  /**
   * The display zone whose civil day decides whether an all-day event is
   * still upcoming. Without it, all-day events fall back to their UTC end.
   */
  displayZone?: string | undefined
}

/** `now` as an instant plus, when a zone is known, its display-zone day. */
interface Clock {
  nowMs: number
  todayKey: string | undefined
}

function clockOf({ now, displayZone }: SearchRequest): Clock {
  return {
    nowMs: now.getTime(),
    todayKey: displayZone === undefined ? undefined : dayKey(now, displayZone),
  }
}

/** Per-group cap: a search is a lookup, not a second agenda. */
export const MAX_HITS_PER_GROUP = 100
const MAX_CHECKLIST_MATCHES = 2
const SNIPPET_LEAD = 24
const SNIPPET_LENGTH = 90

type FieldWeights = { start: number; word: number; inside: number }

const WEIGHTS: Readonly<Record<SearchField | "checklist", FieldWeights>> = {
  title: { start: 100, word: 80, inside: 60 },
  // A renamed subject's feed title: the course code a student still types.
  originalTitle: { start: 90, word: 70, inside: 50 },
  location: { start: 45, word: 45, inside: 40 },
  teachers: { start: 45, word: 45, inside: 40 },
  tags: { start: 30, word: 30, inside: 25 },
  description: { start: 20, word: 20, inside: 15 },
  note: { start: 20, word: 20, inside: 15 },
  checklist: { start: 15, word: 15, inside: 10 },
}

const FIELDS: readonly SearchField[] = [
  "title",
  "originalTitle",
  "location",
  "teachers",
  "tags",
  "description",
  "note",
]

function isWordChar(code: number): boolean {
  return (code >= 97 && code <= 122) || (code >= 48 && code <= 57)
}

interface Occurrence {
  index: number
  weight: number
}

/** The best-weighted occurrence of `token` in a folded string, if any. */
function bestOccurrence(
  foldedText: string,
  token: string,
  weights: FieldWeights,
): Occurrence | undefined {
  let best: Occurrence | undefined
  let index = foldedText.indexOf(token)
  while (index !== -1) {
    const weight =
      index === 0
        ? weights.start
        : isWordChar(foldedText.charCodeAt(index - 1))
          ? weights.inside
          : weights.word
    if (best === undefined || weight > best.weight) best = { index, weight }
    if (weight === weights.start) break
    index = foldedText.indexOf(token, index + 1)
  }
  return best
}

function rangeOf(
  folded: FoldedText,
  occurrence: Occurrence,
  token: string,
): TextRange {
  return sourceRange(folded, occurrence.index, occurrence.index + token.length)
}

/** Cut a description down to a window around its first highlighted range. */
// A cut must not fall inside a character: between a surrogate pair's halves
// or between a letter and the combining marks that decorate it.
function continuesCharacter(text: string, index: number): boolean {
  const code = text.charCodeAt(index)
  return (
    (code >= 0xdc00 && code <= 0xdfff) || (code >= 0x0300 && code <= 0x036f)
  )
}

function clusterStart(text: string, index: number): number {
  let at = index
  while (at > 0 && continuesCharacter(text, at)) at -= 1
  return at
}

function clusterEnd(text: string, index: number): number {
  let at = index
  while (at < text.length && continuesCharacter(text, at)) at += 1
  return at
}

export function snippetAround(
  text: string,
  ranges: readonly TextRange[],
): HighlightedText {
  const first = ranges[0]
  if (first === undefined || text.length <= SNIPPET_LENGTH) {
    return { text, ranges }
  }
  let start = Math.max(0, first.start - SNIPPET_LEAD)
  if (start > 0) {
    const space = text.indexOf(" ", start)
    if (space !== -1 && space < first.start) start = space + 1
  }
  start = clusterStart(text, start)
  const end = clusterEnd(text, Math.min(text.length, start + SNIPPET_LENGTH))
  const prefix = start > 0 ? "…" : ""
  const suffix = end < text.length ? "…" : ""
  const shift = prefix.length - start
  return {
    text: `${prefix}${text.slice(start, end)}${suffix}`,
    ranges: ranges.flatMap((range) =>
      range.start >= start && range.end <= end
        ? [{ start: range.start + shift, end: range.end + shift }]
        : [],
    ),
  }
}

interface ScoredDocument {
  document: SearchDocument
  score: number
  /**
   * It was found through a task: some token was only in a checklist item, or the date
   * stands for its tasks and one of them matched.
   */
  isByTask: boolean
}

function addRange(
  highlights: Partial<Record<SearchField, TextRange[]>>,
  field: SearchField,
  range: TextRange,
): void {
  const ranges = highlights[field]
  if (ranges === undefined) highlights[field] = [range]
  else ranges.push(range)
}

/**
 * Phase 1: score a document against pre-folded plain strings without building
 * highlight offset maps. Only the capped winners pay for `foldText` in Phase 2.
 */
function scoreDocument(
  document: SearchDocument,
  tokens: readonly string[],
): ScoredDocument | undefined {
  let score = 0
  let isByTask = false
  let hasChecklistMatch = false

  for (const token of tokens) {
    let best = 0
    for (const field of FIELDS) {
      const folded = document.folded[field]
      if (folded === undefined) continue
      const occurrence = bestOccurrence(folded, token, WEIGHTS[field])
      if (occurrence !== undefined && occurrence.weight > best) {
        best = occurrence.weight
      }
    }
    let checklistBest = 0
    for (const item of document.checklist) {
      const occurrence = bestOccurrence(item.folded, token, WEIGHTS.checklist)
      if (occurrence !== undefined) {
        hasChecklistMatch = true
        if (occurrence.weight > checklistBest) checklistBest = occurrence.weight
      }
    }
    if (best === 0 && checklistBest === 0) return undefined
    if (best === 0) isByTask = true
    score += best > 0 ? best : checklistBest
  }

  return {
    document,
    score,
    isByTask: isByTask || (document.isForTasks && hasChecklistMatch),
  }
}

/**
 * Phase 2: materialize source-offset highlight ranges, description snippet and
 * checklist matches for a single winning hit (at most MAX_HITS_PER_GROUP).
 */
function buildSearchHit(
  candidate: ScoredDocument,
  group: SearchGroup,
  tokens: readonly string[],
): SearchHit {
  const { document, score } = candidate
  if (tokens.length === 0) {
    return {
      document,
      score,
      group,
      highlights: {},
      descriptionSnippet: undefined,
      checklistMatches: [],
    }
  }

  const highlights: Partial<Record<SearchField, TextRange[]>> = {}
  const foldedFieldCache: Partial<Record<SearchField, FoldedText>> = {}
  const checklistRanges = document.checklist.map((): TextRange[] => [])
  const foldedChecklistCache: (FoldedText | undefined)[] = []

  for (const token of tokens) {
    for (const field of FIELDS) {
      const foldedStr = document.folded[field]
      if (foldedStr === undefined) continue
      const occurrence = bestOccurrence(foldedStr, token, WEIGHTS[field])
      if (occurrence === undefined) continue
      const raw = document.fields[field]
      if (raw === undefined) continue
      const foldedWithOffsets = (foldedFieldCache[field] ??= foldText(raw))
      addRange(highlights, field, rangeOf(foldedWithOffsets, occurrence, token))
    }
    document.checklist.forEach((item, index) => {
      const occurrence = bestOccurrence(item.folded, token, WEIGHTS.checklist)
      if (occurrence === undefined) return
      const foldedWithOffsets = (foldedChecklistCache[index] ??= foldText(
        item.content,
      ))
      checklistRanges[index]?.push(
        rangeOf(foldedWithOffsets, occurrence, token),
      )
    })
  }

  const merged: Partial<Record<SearchField, readonly TextRange[]>> = {}
  for (const field of FIELDS) {
    const ranges = highlights[field]
    if (ranges !== undefined) merged[field] = mergeRanges(ranges)
  }
  const description = document.fields.description
  const descriptionRanges = merged.description
  const checklistMatches: ChecklistMatch[] = []
  document.checklist.forEach((item, index) => {
    const ranges = checklistRanges[index] ?? []
    if (ranges.length === 0 || checklistMatches.length >= MAX_CHECKLIST_MATCHES)
      return
    checklistMatches.push({
      text: item.content,
      ranges: mergeRanges(ranges),
      checked: item.checked,
    })
  })

  return {
    document,
    score,
    group,
    highlights: merged,
    descriptionSnippet:
      description !== undefined && descriptionRanges !== undefined
        ? snippetAround(description, descriptionRanges)
        : undefined,
    checklistMatches,
  }
}

function passesFilters(
  document: SearchDocument,
  filters: SearchFilters,
  clock: Clock,
): boolean {
  if (filters.upcoming && !isUpcoming(document, clock)) return false
  if (filters.exams && !document.isExam) return false
  if (filters.withTasks && document.openTaskCount === 0) return false
  if (filters.personal && document.source !== "personal") return false
  return true
}

/**
 * A series has one line, at its next date. A date that is only there for its tasks shows
 * when the student asked for them, by their words or by the filter.
 */
const standsFor = (
  document: SearchDocument,
  match: ScoredDocument,
  filters: SearchFilters,
): boolean => !document.isForTasks || match.isByTask || filters.withTasks

/**
 * Whether the event is still running or ahead. An all-day event lasts through
 * its floating end day in the display zone (as Tasks Hub's `isNotFinished`),
 * not until UTC midnight.
 */
function isUpcoming(document: SearchDocument, clock: Clock): boolean {
  if (
    document.allDay &&
    document.endDay !== undefined &&
    clock.todayKey !== undefined
  ) {
    return document.endDay > clock.todayKey
  }
  return document.endsAt.getTime() > clock.nowMs
}

function byScoreThenSoonest(
  left: ScoredDocument,
  right: ScoredDocument,
): number {
  return (
    right.score - left.score ||
    left.document.startsAt.getTime() - right.document.startsAt.getTime()
  )
}

function byScoreThenLatest(
  left: ScoredDocument,
  right: ScoredDocument,
): number {
  return (
    right.score - left.score ||
    right.document.startsAt.getTime() - left.document.startsAt.getTime()
  )
}

/** Upcoming first (soonest first), then past (latest first). */
function byTimeline(clock: Clock) {
  return (left: ScoredDocument, right: ScoredDocument): number => {
    const leftUpcoming = isUpcoming(left.document, clock)
    const rightUpcoming = isUpcoming(right.document, clock)
    if (leftUpcoming !== rightUpcoming) return leftUpcoming ? -1 : 1
    return leftUpcoming
      ? byScoreThenSoonest(left, right)
      : byScoreThenLatest(left, right)
  }
}

function scoreFor(
  document: SearchDocument,
  tokens: readonly string[],
): ScoredDocument | undefined {
  if (tokens.length > 0) return scoreDocument(document, tokens)
  return {
    document,
    score: 0,
    isByTask: false,
  }
}

/**
 * How many past events the "Upcoming" filter hides from this request: the
 * matches that turning it off would add. Zero when "Upcoming" is off.
 */
export function countHiddenPastMatches(
  documents: readonly SearchDocument[],
  request: SearchRequest,
): number {
  const { query, filters } = request
  if (!filters.upcoming) return 0
  const tokens = queryTokens(query)
  const clock = clockOf(request)
  const others = { ...filters, upcoming: false }
  let count = 0
  for (const document of documents) {
    if (isUpcoming(document, clock)) continue
    if (!passesFilters(document, others, clock)) continue
    const match = scoreFor(document, tokens)
    if (match && standsFor(document, match, filters)) count += 1
  }
  return count
}

/**
 * Search the pre-folded documents. An empty query lists every document the
 * filters keep (the quick filters); grouping is "upcoming" / "past" by end
 * time, and "tasks" for events only found through a checklist item.
 */
export function searchDocuments(
  documents: readonly SearchDocument[],
  request: SearchRequest,
): SearchResults {
  const { query, filters } = request
  const tokens = queryTokens(query)
  const clock = clockOf(request)
  const groups: Record<SearchGroup, ScoredDocument[]> = {
    upcoming: [],
    past: [],
    tasks: [],
  }

  for (const document of documents) {
    if (!passesFilters(document, filters, clock)) continue
    const match = scoreFor(document, tokens)
    if (!match || !standsFor(document, match, filters)) continue
    const group: SearchGroup = match.isByTask
      ? "tasks"
      : isUpcoming(document, clock)
        ? "upcoming"
        : "past"
    groups[group].push(match)
  }

  groups.upcoming.sort(byScoreThenSoonest)
  groups.past.sort(byScoreThenLatest)
  groups.tasks.sort(byTimeline(clock))

  const sections = (["upcoming", "past", "tasks"] as const).flatMap(
    (group): SearchSection[] =>
      groups[group].length > 0
        ? [
            {
              group,
              hits: groups[group]
                .slice(0, MAX_HITS_PER_GROUP)
                .map((candidate) => buildSearchHit(candidate, group, tokens)),
            },
          ]
        : [],
  )
  return {
    sections,
    total: sections.reduce((sum, section) => sum + section.hits.length, 0),
  }
}
