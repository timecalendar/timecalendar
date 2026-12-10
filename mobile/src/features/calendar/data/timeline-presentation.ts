import type { ChecklistProgress } from "@/features/event-checklists"
import {
  type EventAppearance,
  type EventAppearanceScheme,
  resolveEventAppearance,
} from "@/theme"

import { dayKey, minuteOfDayInZone } from "./day-key"
import { displayEventTitle } from "./event-title"
import { layoutOverlaps, overlapIdentityKey } from "./overlap-layout"
import { classifyTimedEventSupport } from "./timed-support"
import type { CalendarEvent, CalendarEventIdentityV1 } from "./types"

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

function subMinuteMs(instant: Date): number {
  return ((instant.getTime() % MS_PER_MINUTE) + MS_PER_MINUTE) % MS_PER_MINUTE
}

// A supported interval has ONE display-zone offset over [startsAt, endsAt)
// (timed-support rejects any other), so its wall-clock end is its wall-clock
// start plus its real duration — clamped to the end of the day. Reading the end
// off `endsAt`'s own wall clock is wrong when `endsAt` sits exactly on an
// offset transition: on the autumn DST day in Paris, 00:30Z–01:00Z reads
// 02:30 → 02:00 (a negative tile) and 00:00Z–01:00Z reads 02:00 → 02:00 (an
// invisible one).
function endMinute(startsAt: Date, endsAt: Date, startMinute: number): number {
  const wallEndMs =
    startMinute * MS_PER_MINUTE +
    subMinuteMs(startsAt) +
    (endsAt.getTime() - startsAt.getTime())
  return Math.min(MINUTES_PER_DAY, Math.floor(wallEndMs / MS_PER_MINUTE))
}

// The tile's interval on the column's WALL CLOCK (ms since the column's
// midnight). Overlaps are laid out on what the column draws, not on instants:
// on the autumn DST day 02:15 CEST and 02:15 CET are an hour apart as instants
// but occupy the same pixels, so they must share the row in two columns.
function projectedInterval(tile: TimedTileV1) {
  const startsAt = tile.startMinute * MS_PER_MINUTE + subMinuteMs(tile.startsAt)
  return {
    identity: tile.identity,
    startsAt: new Date(startsAt),
    endsAt: new Date(
      startsAt + (tile.endsAt.getTime() - tile.startsAt.getTime()),
    ),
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
  const placements = layoutOverlaps(
    tiles
      .filter((tile) => tile.shape === "interval")
      .map((tile) => projectedInterval(tile)),
  )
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

/** Supported timed events as unplaced tiles, keyed by display-zone day. */
export function bucketTimedTiles(
  events: readonly CalendarEvent[],
  options: TimelineTileOptions,
): Map<string, TimedTileV1[]> {
  const tilesByDay = new Map<string, TimedTileV1[]>()
  const displayZone = options.displayZone
  for (const event of events) {
    const support = classifyTimedEventSupport(event, displayZone)
    if (!support.supported) continue
    const supported = support.event
    const key = dayKey(supported.startsAt, displayZone)
    const startMinute = minuteOfDayInZone(supported.startsAt, displayZone)
    const tile: TimedTileV1 = {
      version: 1,
      identity: { ...supported.identity },
      key: `${supported.identity.source}:${supported.identity.uid}`,
      shape: support.shape,
      title: displayEventTitle(
        supported.title,
        options.localizedNoTitle ?? "(No title)",
      ),
      location: supported.location,
      appearance: resolveEventAppearance({
        color: supported.color,
        scheme: options.scheme ?? "light",
        increasedContrast: options.increasedContrast ?? false,
      }),
      startsAt: new Date(supported.startsAt),
      endsAt: new Date(supported.endsAt),
      startMinute,
      endMinute:
        support.shape === "point"
          ? startMinute
          : endMinute(supported.startsAt, supported.endsAt, startMinute),
      checklist: options.checklistProgress?.get(supported.identity.uid),
      column: 0,
      columns: 1,
      startX: 0,
      endX: 1,
    }
    const current = tilesByDay.get(key)
    if (current === undefined) tilesByDay.set(key, [tile])
    else current.push(tile)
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
