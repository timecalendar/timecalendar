import { type EventAppearance, resolveEventAppearance } from "@/theme"

import {
  type EpochDay,
  epochDayKey,
  epochDayOfInstant,
  epochDayOfKey,
} from "./epoch-day"
import { eventKey } from "./event-date"
import { displayEventTitle } from "./event-title"
import { classifyTimedEventSupport } from "./timed-support"
import type {
  TimelineChecklistProgressV1,
  TimelineTileOptions,
} from "./timeline-presentation"
import type { CalendarEvent, CalendarEventIdentityV1 } from "./types"

/**
 * One event on one column's all-day lane: a date-only event on each civil day
 * it covers, or a timed event of 24 hours or more that crosses midnight on
 * each display-zone day it touches (see `TimedEventPlacement`).
 */
export interface AllDayTileV1 {
  version: 1
  identity: CalendarEventIdentityV1
  /** `source:uid` for a one-day tile, `source:uid:day` for a multi-day span. */
  key: string
  kind: "date-only" | "timed"
  title: string
  location: string | undefined
  /** The class does not take place: its tile is empty, its title crossed out. */
  canceled: boolean
  appearance: EventAppearance
  startsAt: Date
  endsAt: Date
  /** First covered day, YYYY-MM-DD. */
  firstDay: string
  /** Last covered day (inclusive), YYYY-MM-DD. */
  lastDay: string
  /** Number of days the event covers, ≥ 1. */
  spanDays: number
  /** Position of this column's day within the span, 0-based. */
  dayIndex: number
  continuesBefore: boolean
  continuesAfter: boolean
  checklist: TimelineChecklistProgressV1 | undefined
  repeats: boolean
}

// The [first, last] inclusive days an all-day-lane event covers, or undefined
// for a timeline event.
// - date-only events are floating civil days [startDay, endDay): never shifted
//   by the display zone (a UTC-negative zone would read the UTC-midnight
//   `startsAt` as the day before). A degenerate endDay ≤ startDay covers startDay.
// - timed all-day-lane events cover every display-zone day their instants touch;
//   the exclusive end keeps an event ending at midnight off the next day.
function allDaySpan(
  event: CalendarEvent,
  zone: string,
): [first: EpochDay, last: EpochDay] | undefined {
  if (event.kind === "date-only") {
    const first = epochDayOfKey(event.startDay)
    return [first, Math.max(first, epochDayOfKey(event.endDay) - 1)]
  }
  const support = classifyTimedEventSupport(event, zone)
  if (!support.supported || support.placement !== "all-day") return undefined
  return [
    epochDayOfInstant(event.startsAt, zone),
    epochDayOfInstant(new Date(event.endsAt.getTime() - 1), zone),
  ]
}

function compareOrdinal(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0
}

// Earlier spans first, then longer spans (so a lane row stays put across the
// days it covers), date-only before timed, then by start instant and identity.
function compareAllDayTiles(left: AllDayTileV1, right: AllDayTileV1): number {
  const byFirst = compareOrdinal(left.firstDay, right.firstDay)
  if (byFirst !== 0) return byFirst
  const bySpan = right.spanDays - left.spanDays
  if (bySpan !== 0) return bySpan
  if (left.kind !== right.kind) return left.kind === "date-only" ? -1 : 1
  const byStart = left.startsAt.getTime() - right.startsAt.getTime()
  if (byStart !== 0) return byStart
  const bySource = compareOrdinal(left.identity.source, right.identity.source)
  return bySource !== 0
    ? bySource
    : compareOrdinal(left.identity.uid, right.identity.uid)
}

/**
 * The all-day lane of each requested day, sorted. Only the requested days are
 * projected, so a runaway span (a year-long "term" block) costs one tile per
 * visible column, never one per covered day.
 */
export function bucketAllDayTiles(
  events: readonly CalendarEvent[],
  days: readonly string[],
  options: TimelineTileOptions,
): Map<string, AllDayTileV1[]> {
  const columns = days.map((key) => ({ key, day: epochDayOfKey(key) }))
  const tilesByDay = new Map<string, AllDayTileV1[]>()
  for (const event of events) {
    const span = allDaySpan(event, options.displayZone)
    if (span === undefined) continue
    const [first, last] = span
    const spanDays = last - first + 1
    const baseKey = `${event.identity.source}:${eventKey(event.identity)}`
    const covered = columns.filter(
      (column) => column.day >= first && column.day <= last,
    )
    if (covered.length === 0) continue
    const title = displayEventTitle(
      event.title,
      options.localizedNoTitle ?? "(No title)",
    )
    const appearance = resolveEventAppearance({
      color: event.color,
      scheme: options.scheme ?? "light",
      increasedContrast: options.increasedContrast ?? false,
    })
    const firstDay = epochDayKey(first)
    const lastDay = epochDayKey(last)
    for (const column of covered) {
      const tile: AllDayTileV1 = {
        version: 1,
        identity: { ...event.identity },
        key: spanDays > 1 ? `${baseKey}:${column.key}` : baseKey,
        kind: event.kind,
        location: event.location,
        canceled: event.canceled,
        startsAt: new Date(event.startsAt),
        endsAt: new Date(event.endsAt),
        title,
        appearance,
        firstDay,
        lastDay,
        spanDays,
        dayIndex: column.day - first,
        continuesBefore: column.day > first,
        continuesAfter: column.day < last,
        checklist: options.checklistProgress?.get(eventKey(event.identity)),
        repeats: event.series !== undefined,
      }
      const current = tilesByDay.get(column.key)
      if (current === undefined) tilesByDay.set(column.key, [tile])
      else current.push(tile)
    }
  }
  for (const tiles of tilesByDay.values()) tiles.sort(compareAllDayTiles)
  return tilesByDay
}
