import type { ChecklistProgressMap } from "@/features/event-checklists"
import {
  type SubjectOverrideMap,
  withSubjectOverrides,
} from "@/features/subject-customization/data"

import type { CalendarEventRejectionCounts } from "./event-decoder"
import { type HiddenEventFilter, isHiddenByUser } from "./hidden-filter"
import { type PageIndex, type PageSpace } from "./page-index"
import type { CalendarEvent } from "./types"
import type { FirstWeekday } from "./week"
import {
  chunkOfPage,
  type ChunkRange,
  chunkRange,
  type ChunkStart,
  requiredChunks,
} from "./window-chunks"

export const MAX_RESIDENT_CHUNKS = 6

export type PageStatus = "loading" | "ready" | "error"

export interface ChunkRead {
  /** Decoded, unfiltered events intersecting the chunk. */
  events: readonly CalendarEvent[]
  checklist: ChecklistProgressMap
}

export interface CalendarWindowRead {
  chunks: ReadonlyMap<ChunkStart, ChunkRead>
  visibleCalendarIds: ReadonlySet<string>
  rejectedCounts: CalendarEventRejectionCounts
}

export type CalendarWindowReader = (request: {
  chunks: readonly ChunkRange[]
  displayZone: string
}) => CalendarWindowRead | Promise<CalendarWindowRead>

export interface ChunkEntry {
  start: ChunkStart
  status: PageStatus
  /** True while a re-read is pending over rows that are still shown. */
  stale: boolean
  events: readonly CalendarEvent[]
  checklist: ChecklistProgressMap
  error: Error | undefined
  /** Sequence of the read that produced `events`; 0 before the first. */
  revision: number
}

export interface CalendarWindowSnapshot {
  displayZone: string
  firstWeekday: FirstWeekday
  chunks: ReadonlyMap<ChunkStart, ChunkEntry>
  visibleCalendarIds: ReadonlySet<string> | undefined
  /** Bumped whenever the visible calendar set changes; 0 before the first read. */
  calendarsRevision: number
}

export interface CalendarWindowStore {
  subscribe(listener: () => void): () => void
  getSnapshot(): CalendarWindowSnapshot
  /** For a draw that shows the calendar: it first reads what a hidden one put off. */
  getShownSnapshot(): CalendarWindowSnapshot
  /** A hidden calendar puts off what it reads after a change. Shown at first. */
  setShown(isShown: boolean): void
  /** Makes the chunks around `center` resident, reading the missing ones. */
  ensure(space: PageSpace, center: PageIndex): void
  /** Re-reads every resident chunk in one batch, keeping previous rows. */
  invalidate(): void
  configure(environment: {
    displayZone: string
    firstWeekday: FirstWeekday
  }): void
  /** Subscribes to database changes; returns the disconnect. */
  connect(): () => void
}

interface MutableEntry extends ChunkEntry {
  requestedSeq: number
  settledSeq: number
}

const EMPTY_EVENTS: readonly CalendarEvent[] = Object.freeze([])
const EMPTY_CHECKLIST: ChecklistProgressMap = new Map()

// Structural equality over decoded rows (plain objects, arrays, Dates). A re-read
// after an unrelated table write (a checklist tick, another chunk's rows) decodes
// FRESH objects for the same content; comparing structurally keeps the chunk's
// revision, so every cached page presentation over it stays valid.
export function sameValue(left: unknown, right: unknown): boolean {
  if (Object.is(left, right)) return true
  if (left instanceof Date || right instanceof Date) {
    return (
      left instanceof Date &&
      right instanceof Date &&
      left.getTime() === right.getTime()
    )
  }
  if (
    typeof left !== "object" ||
    typeof right !== "object" ||
    left === null ||
    right === null ||
    Array.isArray(left) !== Array.isArray(right)
  ) {
    return false
  }
  const leftKeys = Object.keys(left)
  if (leftKeys.length !== Object.keys(right).length) return false
  return leftKeys.every(
    (key) =>
      Object.prototype.hasOwnProperty.call(right, key) &&
      sameValue(
        (left as Record<string, unknown>)[key],
        (right as Record<string, unknown>)[key],
      ),
  )
}

function sameChecklist(
  left: ChecklistProgressMap,
  right: ChecklistProgressMap,
): boolean {
  if (left.size !== right.size) return false
  for (const [uid, progress] of left) {
    if (!sameValue(progress, right.get(uid))) return false
  }
  return true
}

function sameIds(
  left: ReadonlySet<string> | undefined,
  right: ReadonlySet<string>,
): boolean {
  if (left === undefined || left.size !== right.size) return false
  for (const id of right) if (!left.has(id)) return false
  return true
}

function publicEntry(entry: MutableEntry): ChunkEntry {
  return Object.freeze({
    start: entry.start,
    status: entry.status,
    stale: entry.stale,
    events: entry.events,
    checklist: entry.checklist,
    error: entry.error,
    revision: entry.revision,
  })
}

export function createCalendarWindowStore(options: {
  reader: CalendarWindowReader
  subscribeToChanges: (listener: () => void) => () => void
  /** Runs the last work it was given, later. Without it, nothing is put off. */
  later?: { wait: (work: () => void) => void; cancel: () => void } | undefined
  displayZone: string
  firstWeekday: FirstWeekday
  onRejectedRows?: (
    revision: string,
    counts: CalendarEventRejectionCounts,
  ) => void
  maxResidentChunks?: number
}): CalendarWindowStore {
  const maxResident = options.maxResidentChunks ?? MAX_RESIDENT_CHUNKS
  const listeners = new Set<() => void>()
  // Insertion order is recency: the first entry is the least recently required.
  const entries = new Map<ChunkStart, MutableEntry>()
  let displayZone = options.displayZone
  let firstWeekday = options.firstWeekday
  let visibleCalendarIds: ReadonlySet<string> | undefined
  let calendarsRevision = 0
  let calendarsSeq = 0
  let seq = 0
  let isShown = true
  let isBehind = false
  let isDrawing = false
  let snapshot = buildSnapshot()

  function buildSnapshot(): CalendarWindowSnapshot {
    return Object.freeze({
      displayZone,
      firstWeekday,
      chunks: new Map(
        [...entries].map(([start, entry]) => [start, publicEntry(entry)]),
      ),
      visibleCalendarIds,
      calendarsRevision,
    })
  }

  function publish(): void {
    snapshot = buildSnapshot()
    // React asked for it, and takes it from there.
    if (isDrawing) return
    for (const listener of [...listeners]) listener()
  }

  // A re-read over rows that stay on screen only flips `stale`, which nothing
  // renders: refresh the snapshot so it reads true, without waking every
  // subscriber for a frame identical to the last. The completion publishes.
  function refreshSilently(): void {
    snapshot = buildSnapshot()
  }

  function read(starts: readonly ChunkStart[]): void {
    if (starts.length === 0) return
    seq += 1
    const batch = seq
    for (const start of starts) {
      const entry = entries.get(start)
      if (entry === undefined) {
        entries.set(start, {
          start,
          status: "loading",
          stale: false,
          events: EMPTY_EVENTS,
          checklist: EMPTY_CHECKLIST,
          error: undefined,
          revision: 0,
          requestedSeq: batch,
          settledSeq: 0,
        })
      } else {
        entry.requestedSeq = batch
        entry.stale = entry.status === "ready"
      }
    }
    const zone = displayZone
    const settle = (result: CalendarWindowRead) =>
      complete(batch, starts, result)
    const refuse = (error: unknown) => fail(batch, starts, error)
    let result: ReturnType<CalendarWindowReader>
    try {
      result = options.reader({
        chunks: starts.map((start) => chunkRange(start, zone)),
        displayZone: zone,
      })
    } catch (error) {
      refuse(error)
      return
    }
    if (result instanceof Promise) result.then(settle, refuse)
    else settle(result)
  }

  function complete(
    batch: number,
    starts: readonly ChunkStart[],
    result: CalendarWindowRead,
  ): void {
    let changed = false
    let settled = false
    for (const start of starts) {
      const entry = entries.get(start)
      if (entry === undefined || entry.requestedSeq !== batch) continue
      const chunk = result.chunks.get(start)
      const events = chunk?.events ?? EMPTY_EVENTS
      const checklist = chunk?.checklist ?? EMPTY_CHECKLIST
      const unchanged =
        entry.status === "ready" &&
        sameValue(entry.events, events) &&
        sameChecklist(entry.checklist, checklist)
      entry.stale = false
      entry.settledSeq = batch
      settled = true
      if (entry.error !== undefined) {
        entry.error = undefined
        changed = true
      }
      if (unchanged) continue
      entry.status = "ready"
      entry.events = events
      entry.checklist = checklist
      entry.revision = batch
      changed = true
    }
    if (batch > calendarsSeq) {
      calendarsSeq = batch
      if (!sameIds(visibleCalendarIds, result.visibleCalendarIds)) {
        visibleCalendarIds = result.visibleCalendarIds
        calendarsRevision += 1
        changed = true
      }
    }
    options.onRejectedRows?.("calendar-window", result.rejectedCounts)
    if (changed) publish()
    else if (settled) refreshSilently()
  }

  function fail(
    batch: number,
    starts: readonly ChunkStart[],
    error: unknown,
  ): void {
    let changed = false
    const failure = error instanceof Error ? error : new Error(String(error))
    for (const start of starts) {
      const entry = entries.get(start)
      if (entry === undefined || entry.requestedSeq !== batch) continue
      if (entry.status !== "ready") entry.status = "error"
      entry.stale = false
      entry.error = failure
      entry.settledSeq = batch
      changed = true
    }
    if (changed) publish()
  }

  function evict(required: ReadonlySet<ChunkStart>): void {
    for (const start of entries.keys()) {
      if (entries.size <= maxResident) return
      if (!required.has(start)) entries.delete(start)
    }
  }

  // Re-reads every resident chunk. Ready chunks keep their rows (only `stale`
  // flips, silently); a chunk still loading or in error is unchanged until the
  // read settles, so there is nothing to publish yet.
  function reReadResident(): void {
    const resident = [...entries.keys()]
    read(resident)
    if (resident.length > 0) refreshSilently()
  }

  function onChange(): void {
    if (isShown || options.later === undefined) {
      reReadResident()
      return
    }
    isBehind = true
    options.later.wait(() => {
      isBehind = false
      reReadResident()
      // A draw that React gave up may have read the change without showing it.
      publish()
    })
  }

  function isInFlight(entry: MutableEntry): boolean {
    return entry.requestedSeq !== entry.settledSeq
  }

  return {
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    getSnapshot: () => snapshot,
    getShownSnapshot() {
      if (isBehind) {
        isBehind = false
        isDrawing = true
        reReadResident()
        isDrawing = false
      }
      return snapshot
    },
    setShown(next) {
      isShown = next
      if (isShown) options.later?.cancel()
    },
    ensure(space, center) {
      if (space.firstWeekday !== firstWeekday) {
        throw new RangeError("Page space firstWeekday differs from the store")
      }
      const required = requiredChunks(space, center)
      const missing: ChunkStart[] = []
      for (const start of required) {
        const entry = entries.get(start)
        if (entry === undefined) {
          missing.push(start)
          continue
        }
        entries.delete(start)
        entries.set(start, entry)
        if (entry.status === "error" && !isInFlight(entry)) missing.push(start)
      }
      const before = entries.size
      read(missing)
      evict(new Set(required))
      if (missing.length > 0 || entries.size !== before) publish()
    },
    invalidate() {
      reReadResident()
    },
    configure(environment) {
      if (environment.firstWeekday !== firstWeekday) {
        firstWeekday = environment.firstWeekday
        displayZone = environment.displayZone
        entries.clear()
        publish()
        return
      }
      if (environment.displayZone === displayZone) return
      displayZone = environment.displayZone
      const resident = [...entries.keys()]
      read(resident)
      publish()
    },
    connect() {
      const disconnect = options.subscribeToChanges(onChange)
      reReadResident()
      return () => {
        disconnect()
        options.later?.cancel()
      }
    },
  }
}

export interface PageEvents {
  status: PageStatus
  events: readonly CalendarEvent[]
  checklist: ChecklistProgressMap
  error: Error | undefined
  /** Changes whenever the page's rows change. */
  revision: number
}

export type PageEventFilter = HiddenEventFilter & {
  /**
   * The student's subject overrides, applied to the SYNCED rows left after the
   * hidden/visibility filter — after it, because hide-by-name matches the feed
   * title — and before any presentation, so a custom color goes through the
   * same event appearance as a feed color.
   */
  subjects?: SubjectOverrideMap | undefined
}

/**
 * The page's chunk rows with the user's filters applied. A page whose chunk
 * has not been read yet is `loading` with no events, never a ready empty page.
 * A cancelled class stays: its tile is drawn crossed out.
 */
export function selectPageEvents(
  snapshot: CalendarWindowSnapshot,
  space: PageSpace,
  index: PageIndex,
  filter: PageEventFilter,
): PageEvents {
  const entry = snapshot.chunks.get(chunkOfPage(space, index))
  if (entry === undefined || entry.status === "loading") {
    return {
      status: "loading",
      events: EMPTY_EVENTS,
      checklist: EMPTY_CHECKLIST,
      error: undefined,
      revision: 0,
    }
  }
  const visible = snapshot.visibleCalendarIds
  const selected =
    entry.status === "error"
      ? EMPTY_EVENTS
      : entry.events.filter(
          (event) =>
            !isHiddenByUser(event, filter) &&
            (event.identity.source === "personal" ||
              (event.userCalendarId !== undefined &&
                visible?.has(event.userCalendarId) === true)),
        )
  const events =
    filter.subjects === undefined
      ? selected
      : withSubjectOverrides(selected, filter.subjects)
  return {
    status: entry.status,
    events,
    checklist: entry.checklist,
    error: entry.error,
    revision: entry.revision,
  }
}
