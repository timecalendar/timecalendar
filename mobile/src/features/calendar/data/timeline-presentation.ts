import type { ChecklistProgress } from "@/features/event-checklists"
import {
  type EventAppearance,
  type EventAppearanceScheme,
  resolveEventAppearance,
} from "@/theme"

import { dayKey, minuteOfDayInZone, zoneOffsetMinutes } from "./day-key"
import { epochDayKey, epochDayOfInstant, epochDayStart } from "./epoch-day"
import { displayEventTitle } from "./event-title"
import { layoutOverlaps, overlapIdentityKey } from "./overlap-layout"
import { classifyTimedEventSupport } from "./timed-support"
import type {
  CalendarEvent,
  CalendarEventIdentityV1,
  TimedCalendarEventV1,
} from "./types"

export type TimelineChecklistProgressV1 = ChecklistProgress

export interface TimedTileV1 {
  version: 1
  identity: CalendarEventIdentityV1
  key: string
  shape: "point" | "interval"
  title: string
  location: string | undefined
  appearance: EventAppearance
  startsAt: Date
  endsAt: Date
  startMinute: number
  endMinute: number
  /** The event started on an earlier display-zone day (an overnight segment). */
  continuesBefore: boolean
  /** The event goes on past this display-zone day (an overnight segment). */
  continuesAfter: boolean
  checklist: TimelineChecklistProgressV1 | undefined
  column: number
  columns: number
  startX: number
  endX: number
}

export interface CalendarTimelineColumnV1 {
  version: 1
  key: string
  date: Date
  weekday: 0 | 1 | 2 | 3 | 4 | 5 | 6
  isWeekend: boolean
  tiles: readonly TimedTileV1[]
}

export interface CalendarTimelinePageV1 {
  version: 1
  direction: -1 | 0 | 1
  key: string
  columns: readonly CalendarTimelineColumnV1[]
}

const MS_PER_MINUTE = 60_000
const MINUTES_PER_DAY = 24 * 60
const MS_PER_DAY = MINUTES_PER_DAY * MS_PER_MINUTE

function subMinuteMs(instant: Date): number {
  return ((instant.getTime() % MS_PER_MINUTE) + MS_PER_MINUTE) % MS_PER_MINUTE
}

// The wall-clock end of a segment [segStart, segEnd) on its column, clamped to
// the end of the day and never before `startMinute + 1` (no empty or negative
// tile). With ONE display-zone offset over the segment, the wall-clock end is
// the wall-clock start plus the real duration. Reading the end off `segEnd`'s
// own wall clock is wrong when `segEnd` sits exactly on an offset transition:
// on the autumn DST day in Paris, 00:30Z–01:00Z reads 02:30 → 02:00 (a
// negative tile) and 00:00Z–01:00Z reads 02:00 → 02:00 (an invisible one).
// Across a transition the segment is drawn on the wall clock it shows (01:30
// CET → 04:30 CEST spans 01:30–04:30), unless the fold puts the wall end
// before the start (02:45 CEST → 02:15 CET), where the real duration is drawn.
function segmentEndMinute(
  segStart: Date,
  segEnd: Date,
  startMinute: number,
  zone: string,
  mayCrossOffsetTransition: boolean,
): number {
  const durationEnd = Math.floor(
    (startMinute * MS_PER_MINUTE +
      subMinuteMs(segStart) +
      (segEnd.getTime() - segStart.getTime())) /
      MS_PER_MINUTE,
  )
  let end = durationEnd
  if (
    mayCrossOffsetTransition &&
    zoneOffsetMinutes(segStart, zone) !==
      zoneOffsetMinutes(new Date(segEnd.getTime() - 1), zone)
  ) {
    const wallEnd = minuteOfDayInZone(segEnd, zone)
    if (wallEnd > startMinute) end = wallEnd
  }
  return Math.max(startMinute + 1, Math.min(MINUTES_PER_DAY, end))
}

interface TimedSegment {
  day: string
  startMinute: number
  endMinute: number
  continuesBefore: boolean
  continuesAfter: boolean
}

// One segment per display-zone day the event touches. A point, or an interval
// within one day, is a single segment; an overnight interval is split at each
// display-zone day start: [start, 24:00) on its first day, [00:00, end) on its
// last, whole days in between.
function timedSegments(
  event: TimedCalendarEventV1,
  shape: "point" | "interval",
  zone: string,
): TimedSegment[] {
  if (shape === "point") {
    const minute = minuteOfDayInZone(event.startsAt, zone)
    return [
      {
        day: dayKey(event.startsAt, zone),
        startMinute: minute,
        endMinute: minute,
        continuesBefore: false,
        continuesAfter: false,
      },
    ]
  }
  const startsAt = event.startsAt.getTime()
  const endsAt = event.endsAt.getTime()
  const first = epochDayOfInstant(event.startsAt, zone)
  const last = epochDayOfInstant(new Date(endsAt - 1), zone)
  const segments: TimedSegment[] = []
  for (let day = first; day <= last; day += 1) {
    const dayStart = epochDayStart(day, zone).getTime()
    const nextStart = epochDayStart(day + 1, zone).getTime()
    const segStart = new Date(Math.max(startsAt, dayStart))
    const segEnd = new Date(Math.min(endsAt, nextStart))
    if (segEnd.getTime() <= segStart.getTime()) continue
    const startMinute = minuteOfDayInZone(segStart, zone)
    const mayCrossOffsetTransition = nextStart - dayStart !== MS_PER_DAY
    segments.push({
      day: epochDayKey(day),
      startMinute,
      endMinute:
        segEnd.getTime() === nextStart
          ? MINUTES_PER_DAY
          : segmentEndMinute(
              segStart,
              segEnd,
              startMinute,
              zone,
              mayCrossOffsetTransition,
            ),
      continuesBefore: startsAt < dayStart,
      continuesAfter: endsAt > nextStart,
    })
  }
  return segments
}

// Whether segmentEndMinute clamped the end up to `startMinute + 1` because the
// segment really ends inside its start minute (the end's own minute is then
// `startMinute`, not `endMinute`).
function endMinuteWasClamped(tile: TimedTileV1): boolean {
  if (tile.endMinute !== tile.startMinute + 1) return false
  if (tile.continuesBefore) return true
  const realEnd =
    subMinuteMs(tile.startsAt) +
    (tile.endsAt.getTime() - tile.startsAt.getTime())
  return realEnd < MS_PER_MINUTE
}

// The tile's interval on the column's WALL CLOCK (ms since the column's
// midnight). Overlaps are laid out on what the column draws, not on instants:
// on the autumn DST day 02:15 CEST and 02:15 CET are an hour apart as instants
// but occupy the same pixels, so they must share the row in two columns.
//
// The end keeps its seconds only when `endMinute` is the end's own minute. A
// sub-minute tile (10:00:10–10:00:40) has its end clamped UP to
// `startMinute + 1` (10:01); adding the end's 40 s there would inflate it to
// 10:01:40 and steal a column from a 10:01:00 neighbour it never touches. A
// clamped end is projected at the drawn minute boundary instead. A
// continuation's segment start (the day start) is not on the tile, so a
// one-minute continuation is projected at its drawn boundary too.
function projectedInterval(tile: TimedTileV1) {
  const startsAt =
    tile.startMinute * MS_PER_MINUTE +
    (tile.continuesBefore ? 0 : subMinuteMs(tile.startsAt))
  const endsAt =
    tile.endMinute >= MINUTES_PER_DAY || endMinuteWasClamped(tile)
      ? Math.min(tile.endMinute, MINUTES_PER_DAY) * MS_PER_MINUTE
      : tile.endMinute * MS_PER_MINUTE + subMinuteMs(tile.endsAt)
  return {
    identity: tile.identity,
    startsAt: new Date(startsAt),
    endsAt: new Date(Math.max(startsAt + 1, endsAt)),
  }
}

function compareOrdinal(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0
}

function compareTiles(left: TimedTileV1, right: TimedTileV1): number {
  const byStart = left.startsAt.getTime() - right.startsAt.getTime()
  if (byStart !== 0) return byStart
  const byEnd = left.endsAt.getTime() - right.endsAt.getTime()
  if (byEnd !== 0) return byEnd
  const bySource = compareOrdinal(left.identity.source, right.identity.source)
  return bySource !== 0
    ? bySource
    : compareOrdinal(left.identity.uid, right.identity.uid)
}

function placeDayTiles(tiles: readonly TimedTileV1[]): TimedTileV1[] {
  const identities = new Set<string>()
  for (const tile of tiles) {
    const key = overlapIdentityKey(tile.identity)
    if (identities.has(key)) {
      throw new RangeError("Timeline identities must be unique within a day")
    }
    identities.add(key)
  }
  const intervals: ReturnType<typeof projectedInterval>[] = []
  for (const tile of tiles) {
    if (tile.shape === "interval") intervals.push(projectedInterval(tile))
  }
  const placements = layoutOverlaps(intervals)
  return tiles.map((tile) => {
    const placement = placements.get(overlapIdentityKey(tile.identity))
    return {
      ...tile,
      column: placement?.column ?? 0,
      columns: placement?.columns ?? 1,
      startX: placement?.startX ?? 0,
      endX: placement?.endX ?? 1,
    }
  })
}

export interface TimelineTileOptions {
  displayZone: string
  checklistProgress?: ReadonlyMap<string, TimelineChecklistProgressV1>
  localizedNoTitle?: string
  scheme?: EventAppearanceScheme
  increasedContrast?: boolean
}

/**
 * Timeline-placed timed events as unplaced tiles, keyed by display-zone day.
 * An overnight event yields one tile per day it touches, keyed
 * `source:uid:day`; a single-day event keeps the `source:uid` key. Date-only
 * events and timed events of the all-day lane are not timeline tiles.
 */
export function bucketTimedTiles(
  events: readonly CalendarEvent[],
  options: TimelineTileOptions,
): Map<string, TimedTileV1[]> {
  const tilesByDay = new Map<string, TimedTileV1[]>()
  const displayZone = options.displayZone
  for (const event of events) {
    const support = classifyTimedEventSupport(event, displayZone)
    if (!support.supported || support.placement !== "timeline") continue
    const supported = support.event
    const segments = timedSegments(supported, support.shape, displayZone)
    const baseKey = `${supported.identity.source}:${supported.identity.uid}`
    const title = displayEventTitle(
      supported.title,
      options.localizedNoTitle ?? "(No title)",
    )
    const appearance = resolveEventAppearance({
      color: supported.color,
      scheme: options.scheme ?? "light",
      increasedContrast: options.increasedContrast ?? false,
    })
    for (const segment of segments) {
      const tile: TimedTileV1 = {
        version: 1,
        identity: { ...supported.identity },
        key: segments.length > 1 ? `${baseKey}:${segment.day}` : baseKey,
        shape: support.shape,
        title,
        location: supported.location,
        appearance,
        startsAt: new Date(supported.startsAt),
        endsAt: new Date(supported.endsAt),
        startMinute: segment.startMinute,
        endMinute: segment.endMinute,
        continuesBefore: segment.continuesBefore,
        continuesAfter: segment.continuesAfter,
        checklist: options.checklistProgress?.get(supported.identity.uid),
        column: 0,
        columns: 1,
        startX: 0,
        endX: 1,
      }
      const current = tilesByDay.get(segment.day)
      if (current === undefined) tilesByDay.set(segment.day, [tile])
      else current.push(tile)
    }
  }
  return tilesByDay
}

/** Placed, chronologically sorted tiles for one column's day. */
export function timelineColumnTiles(
  tilesByDay: ReadonlyMap<string, readonly TimedTileV1[]>,
  dayKey: string,
): TimedTileV1[] {
  return placeDayTiles(tilesByDay.get(dayKey) ?? []).sort(compareTiles)
}
