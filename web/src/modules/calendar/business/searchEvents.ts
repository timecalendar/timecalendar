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

const FUSE_OPTIONS: IFuseOptions<SearchableEvent> = {
  keys: [
    { name: "title", weight: 3 },
    { name: "originalTitle", weight: 2.5 },
    { name: "location", weight: 2 },
    { name: "teachers", weight: 2 },
    { name: "tags.name", weight: 1.5 },
    { name: "subjectNote", weight: 1.5 },
    { name: "calendarName", weight: 1 },
    { name: "description", weight: 0.5 },
  ],
  includeScore: true,
  ignoreLocation: true,
  ignoreDiacritics: true,
  threshold: 0.34,
  minMatchCharLength: 1,
}

/**
 * Courses whose scores lie within this of the tier's best are equally relevant
 * (Fuse scores run from 0, exact, to 1).
 */
const SCORE_TIER = 0.1

// The whole title, not the one on screen: two long titles can look the same.
const courseKey = (event: SearchableEvent) =>
  normalizeSubjectKey(event.originalTitle ?? event.title)

const isUpcoming = (event: SearchableEvent, now: number) =>
  Date.parse(event.end) > now

/** Soonest first among upcoming events, most recent first among past ones. */
function compareByTime(
  a: SearchableEvent,
  b: SearchableEvent,
  upcoming: boolean,
): number {
  const difference = Date.parse(a.start) - Date.parse(b.start)
  return upcoming ? difference : -difference
}

/** The courses still to come, soonest first. */
export function upcomingEvents<T extends SearchableEvent>(
  events: readonly T[],
  now: Date,
  limit = SEARCH_RESULT_LIMIT,
): T[] {
  const time = now.getTime()
  return events
    .filter((event) => isUpcoming(event, time))
    .sort((a, b) => Date.parse(a.start) - Date.parse(b.start))
    .slice(0, limit)
}

export type EventSearch<T> = (query: string, now: Date) => T[]

/**
 * Indexes `events` once and returns the search: up to `limit` matches by
 * relevance, or the upcoming courses for an empty query.
 */
export function createEventSearch<T extends SearchableEvent>(
  events: readonly T[],
  limit = SEARCH_RESULT_LIMIT,
): EventSearch<T> {
  const fuse = new Fuse<T>(events, FUSE_OPTIONS)
  return (query, now) => {
    const trimmed = query.trim()
    if (!trimmed) return upcomingEvents(events, now, limit)
    const time = now.getTime()
    const matches = fuse.search(trimmed.slice(0, 100))

    const bestScore = new Map<string, number>()
    for (const { item, score = 0 } of matches) {
      const key = courseKey(item)
      bestScore.set(key, Math.min(score, bestScore.get(key) ?? 1))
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

    const sorted = matches
      .map(({ item }) => ({
        item,
        key: courseKey(item),
        upcoming: isUpcoming(item, time),
        tier: tiers.get(courseKey(item)) ?? 0,
      }))
      .sort(
        (a, b) =>
          Number(b.upcoming) - Number(a.upcoming) ||
          a.tier - b.tier ||
          compareByTime(a.item, b.item, a.upcoming),
      )

    const counts = new Map<string, number>()
    const capped: T[] = []
    for (const entry of sorted) {
      const seen = counts.get(entry.key) ?? 0
      if (seen >= MAX_OCCURRENCES_PER_COURSE) continue
      counts.set(entry.key, seen + 1)
      capped.push(entry.item)
      if (capped.length >= limit) break
    }
    return capped
  }
}

/** One-off search; prefer `createEventSearch` to reuse the index. */
export const searchEvents = <T extends SearchableEvent>(
  events: readonly T[],
  query: string,
  now: Date,
  limit = SEARCH_RESULT_LIMIT,
): T[] => createEventSearch(events, limit)(query, now)
