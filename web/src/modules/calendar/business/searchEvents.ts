import Fuse, { type IFuseOptions } from "fuse.js"
import { normalizeSubjectKey } from "@timecalendar/client-core/subjects"
import type { WorkspaceEvent } from "../types"

// The quick course search (⌘K): fuzzy matching over what a student remembers
// of a course (its title, room, teacher, tags or calendar), accent-insensitive.
// Students look for the next session of a course: upcoming matches come first,
// then past ones. Within each, courses rank by relevance (every occurrence of a
// course shares its best score, so a description match on one week does not
// split the course), and equally relevant ones read chronologically.

export const SEARCH_RESULT_LIMIT = 40
const MAX_OCCURRENCES_PER_COURSE = 4

type SearchableEvent = Pick<
  WorkspaceEvent,
  | "title"
  | "originalTitle"
  | "subjectNote"
  | "type"
  | "start"
  | "end"
  | "location"
  | "teachers"
  | "description"
  | "tags"
  | "calendarName"
>

const FUSE_FIELD_OPTIONS: IFuseOptions<{ value: string }> = {
  keys: ["value"],
  includeScore: true,
  ignoreLocation: true,
  ignoreDiacritics: true,
  threshold: 0.34,
  minMatchCharLength: 1,
}

const FIELD_WEIGHTS = {
  title: 3,
  originalTitle: 2.5,
  location: 2,
  teachers: 2,
  tags: 1.5,
  subjectNote: 1.5,
  calendarName: 1,
  description: 0.5,
} as const

/**
 * Courses whose scores lie within this of the tier's best are equally relevant
 * (Fuse scores run from 0, exact, to 1).
 */
const SCORE_TIER = 0.1
const DIACRITICS = /[\u0300-\u036f]/g
const NO_MATCH = 2

const foldRaw = (value: string) =>
  value.normalize("NFD").replace(DIACRITICS, "").toLowerCase()

const countWords = (value: string): number => {
  let count = 0
  let inWord = false
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i)
    const space = code === 32 || code === 9 || code === 10 || code === 13
    if (space) {
      inWord = false
    } else if (!inWord) {
      inWord = true
      count += 1
    }
  }
  return count
}

type IndexedEvent<T> = {
  item: T
  key: string
  startMs: number
  endMs: number
  title: string
  titleWords: number
  originalTitle: string
  originalTitleWords: number
  location: string
  teachers: string
  tags: string
  subjectNote: string
  calendarName: string
  description: string
}

type FieldEntry = {
  value: string
  indices: number[]
}

type FieldFuse = {
  weight: number
  fuse: Fuse<FieldEntry>
}

const scoreField = (
  field: string,
  q: string,
  tokens: readonly string[],
  weight: number,
  wordCount: number,
  useWordPenalty: boolean,
): number => {
  if (!field) return NO_MATCH
  const base = (3 - weight) * 0.12
  const idx = field.indexOf(q)
  if (idx !== -1) {
    if (field === q && weight === 3) return 0
    const prefixPenalty = idx === 0 ? 0 : 0.015
    if (useWordPenalty) {
      const lengthPenalty = Math.min(
        0.35,
        (1 - q.length / field.length) * 0.12 +
          Math.max(0, wordCount - tokens.length) * 0.04,
      )
      return base + prefixPenalty + lengthPenalty
    }
    return base + prefixPenalty + (1 - q.length / field.length) * 0.05
  }
  if (tokens.length > 1) {
    for (let i = 0; i < tokens.length; i += 1) {
      if (!field.includes(tokens[i]!)) return NO_MATCH
    }
    return base + 0.05
  }
  return NO_MATCH
}

const scoreIndexed = <T>(
  entry: IndexedEvent<T>,
  q: string,
  tokens: readonly string[],
): number => {
  let best = scoreField(entry.title, q, tokens, 3, entry.titleWords, true)
  if (best <= 0.06) return best

  if (entry.originalTitle) {
    const score = scoreField(
      entry.originalTitle,
      q,
      tokens,
      2.5,
      entry.originalTitleWords,
      true,
    )
    if (score < best) best = score
    if (best <= 0.12) return best
  }

  if (entry.location) {
    const score = scoreField(entry.location, q, tokens, 2, 0, false)
    if (score < best) best = score
  }
  if (entry.teachers) {
    const score = scoreField(entry.teachers, q, tokens, 2, 0, false)
    if (score < best) best = score
  }
  if (best <= 0.18) return best

  if (entry.tags) {
    const score = scoreField(entry.tags, q, tokens, 1.5, 0, false)
    if (score < best) best = score
  }
  if (entry.subjectNote) {
    const score = scoreField(entry.subjectNote, q, tokens, 1.5, 0, false)
    if (score < best) best = score
  }
  if (best <= 0.24) return best

  if (entry.calendarName) {
    const score = scoreField(entry.calendarName, q, tokens, 1, 0, false)
    if (score < best) best = score
  }
  if (best <= 0.3) return best

  if (entry.description) {
    const score = scoreField(entry.description, q, tokens, 0.5, 0, false)
    if (score < best) best = score
  }

  if (best === NO_MATCH && tokens.length > 1) {
    for (let i = 0; i < tokens.length; i += 1) {
      const token = tokens[i]!
      if (
        !entry.title.includes(token) &&
        !entry.originalTitle.includes(token) &&
        !entry.location.includes(token) &&
        !entry.teachers.includes(token) &&
        !entry.tags.includes(token) &&
        !entry.subjectNote.includes(token) &&
        !entry.calendarName.includes(token) &&
        !entry.description.includes(token)
      ) {
        return NO_MATCH
      }
    }
    return 0.18
  }

  return best
}

/** The courses still to come, soonest first. */
export function upcomingEvents<T extends SearchableEvent>(
  events: readonly T[],
  now: Date,
): T[] {
  const time = now.getTime()
  const timed: { item: T; startMs: number }[] = []
  for (let i = 0; i < events.length; i += 1) {
    const item = events[i]!
    if (Date.parse(item.end) > time) {
      timed.push({ item, startMs: Date.parse(item.start) })
    }
  }
  timed.sort((a, b) => a.startMs - b.startMs)
  return timed.map(({ item }) => item)
}

export type FoundEvents<T> = {
  /** Up to `limit`, with a few sessions of each course. */
  first: T[]
  /** The others, in the same order. */
  rest: T[]
}
export type EventSearch<T> = (query: string, now: Date) => FoundEvents<T>

/**
 * Indexes `events` once and returns the search: every match by relevance, or the
 * upcoming courses for an empty query.
 */
export function createEventSearch<T extends SearchableEvent>(
  events: readonly T[],
  limit = SEARCH_RESULT_LIMIT,
): EventSearch<T> {
  const foldCache = new Map<string, string>()
  const fold = (value: string | null | undefined): string => {
    if (!value) return ""
    let folded = foldCache.get(value)
    if (folded === undefined) {
      folded = foldRaw(value)
      foldCache.set(value, folded)
    }
    return folded
  }
  const keyCache = new Map<string, string>()
  const keyOf = (rawTitle: string): string => {
    let key = keyCache.get(rawTitle)
    if (key === undefined) {
      key = normalizeSubjectKey(rawTitle)
      keyCache.set(rawTitle, key)
    }
    return key
  }

  const indexed: IndexedEvent<T>[] = []
  let isSortedByStart = true
  let prevStartMs = -Infinity

  for (let i = 0; i < events.length; i += 1) {
    const item = events[i]!
    const startMs = Date.parse(item.start)
    const endMs = Date.parse(item.end)
    if (startMs < prevStartMs) isSortedByStart = false
    prevStartMs = startMs

    const title = fold(item.title)
    const rawOriginal =
      item.originalTitle && item.originalTitle !== item.title
        ? item.originalTitle
        : undefined
    const originalTitle = fold(rawOriginal)
    const teachers =
      item.teachers.length === 0
        ? ""
        : item.teachers.length === 1
          ? fold(item.teachers[0])
          : item.teachers.map(fold).join("\0")
    const tags =
      item.tags.length === 0
        ? ""
        : item.tags.length === 1
          ? fold(item.tags[0]!.name)
          : item.tags.map((tag) => fold(tag.name)).join("\0")

    indexed.push({
      item,
      key: keyOf(item.originalTitle ?? item.title),
      startMs,
      endMs,
      title,
      titleWords: countWords(title),
      originalTitle,
      originalTitleWords: originalTitle ? countWords(originalTitle) : 0,
      location: fold(item.location),
      teachers,
      tags,
      subjectNote: fold(item.subjectNote),
      calendarName: fold(item.calendarName),
      description: fold(item.description),
    })
  }

  let fieldFuses: FieldFuse[] | null = null
  const getFieldFuses = (): FieldFuse[] => {
    if (fieldFuses) return fieldFuses
    const addValue = (
      map: Map<string, FieldEntry>,
      value: string | null | undefined,
      idx: number,
    ) => {
      if (!value) return
      let entry = map.get(value)
      if (!entry) {
        entry = { value, indices: [idx] }
        map.set(value, entry)
      } else {
        entry.indices.push(idx)
      }
    }
    const buckets: Record<
      keyof typeof FIELD_WEIGHTS,
      Map<string, FieldEntry>
    > = {
      title: new Map(),
      originalTitle: new Map(),
      location: new Map(),
      teachers: new Map(),
      tags: new Map(),
      subjectNote: new Map(),
      calendarName: new Map(),
      description: new Map(),
    }
    for (let i = 0; i < indexed.length; i += 1) {
      const item = indexed[i]!.item
      addValue(buckets.title, item.title, i)
      if (item.originalTitle && item.originalTitle !== item.title) {
        addValue(buckets.originalTitle, item.originalTitle, i)
      }
      addValue(buckets.location, item.location, i)
      for (let t = 0; t < item.teachers.length; t += 1) {
        addValue(buckets.teachers, item.teachers[t], i)
      }
      for (let t = 0; t < item.tags.length; t += 1) {
        addValue(buckets.tags, item.tags[t]!.name, i)
      }
      addValue(buckets.subjectNote, item.subjectNote, i)
      addValue(buckets.calendarName, item.calendarName, i)
      addValue(buckets.description, item.description, i)
    }
    fieldFuses = (
      Object.entries(FIELD_WEIGHTS) as [keyof typeof FIELD_WEIGHTS, number][]
    )
      .filter(([name]) => buckets[name].size > 0)
      .map(([name, weight]) => ({
        weight,
        fuse: new Fuse([...buckets[name].values()], FUSE_FIELD_OPTIONS),
      }))
    return fieldFuses
  }

  return (query, now) => {
    const trimmed = query.trim()
    const time = now.getTime()
    if (!trimmed) {
      const upcoming: IndexedEvent<T>[] = []
      for (let i = 0; i < indexed.length; i += 1) {
        const entry = indexed[i]!
        if (entry.endMs > time) upcoming.push(entry)
      }
      if (!isSortedByStart) upcoming.sort((a, b) => a.startMs - b.startMs)
      const first: T[] = []
      const rest: T[] = []
      const firstEnd = Math.min(limit, upcoming.length)
      for (let i = 0; i < firstEnd; i += 1) first.push(upcoming[i]!.item)
      for (let i = firstEnd; i < upcoming.length; i += 1)
        rest.push(upcoming[i]!.item)
      return { first, rest }
    }

    const bounded = trimmed.slice(0, 100)
    const foldedQuery = foldRaw(bounded)
    const tokens = foldedQuery.split(/\s+/).filter(Boolean)

    const matched: { entry: IndexedEvent<T>; score: number }[] = []
    if (tokens.length > 0) {
      for (let i = 0; i < indexed.length; i += 1) {
        const entry = indexed[i]!
        const score = scoreIndexed(entry, foldedQuery, tokens)
        if (score < NO_MATCH) matched.push({ entry, score })
      }
    }

    if (matched.length === 0) {
      const bestByIndex = new Map<number, number>()
      for (const { weight, fuse } of getFieldFuses()) {
        const base = (3 - weight) * 0.12
        const hits = fuse.search(bounded)
        for (let i = 0; i < hits.length; i += 1) {
          const { item: fieldEntry, score = 0 } = hits[i]!
          const weighted = base + score * 0.5
          for (let j = 0; j < fieldEntry.indices.length; j += 1) {
            const idx = fieldEntry.indices[j]!
            const prev = bestByIndex.get(idx)
            if (prev === undefined || weighted < prev)
              bestByIndex.set(idx, weighted)
          }
        }
      }
      for (const [idx, score] of bestByIndex) {
        matched.push({ entry: indexed[idx]!, score })
      }
    }

    if (matched.length === 0) return { first: [], rest: [] }

    const bestScore = new Map<string, number>()
    for (let i = 0; i < matched.length; i += 1) {
      const { entry, score } = matched[i]!
      const prev = bestScore.get(entry.key)
      if (prev === undefined || score < prev) bestScore.set(entry.key, score)
    }

    const tiers = new Map<string, number>()
    let tier = 0
    let tierStart: number | null = null
    for (const [key, score] of [...bestScore].sort((a, b) => a[1] - b[1])) {
      if (tierStart === null) tierStart = score
      else if (score - tierStart > SCORE_TIER) {
        tier += 1
        tierStart = score
      }
      tiers.set(key, tier)
    }

    const ranked = matched.map(({ entry }) => ({
      entry,
      upcoming: entry.endMs > time,
      tier: tiers.get(entry.key) ?? 0,
    }))
    ranked.sort((a, b) => {
      if (a.upcoming !== b.upcoming) return a.upcoming ? -1 : 1
      if (a.tier !== b.tier) return a.tier - b.tier
      const diff = a.entry.startMs - b.entry.startMs
      return a.upcoming ? diff : -diff
    })

    const counts = new Map<string, number>()
    const first: T[] = []
    const rest: T[] = []
    for (let i = 0; i < ranked.length; i += 1) {
      const { entry } = ranked[i]!
      const seen = counts.get(entry.key) ?? 0
      counts.set(entry.key, seen + 1)
      if (seen < MAX_OCCURRENCES_PER_COURSE && first.length < limit)
        first.push(entry.item)
      else rest.push(entry.item)
    }
    return { first, rest }
  }
}

/** The first results of one search; `createEventSearch` reuses the index. */
export const searchEvents = <T extends SearchableEvent>(
  events: readonly T[],
  query: string,
  now: Date,
  limit = SEARCH_RESULT_LIMIT,
): T[] => createEventSearch(events, limit)(query, now).first
