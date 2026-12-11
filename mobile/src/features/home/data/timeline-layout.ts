import { formatInTimeZone } from "date-fns-tz"

import {
  addDaysInZone,
  type CalendarEvent,
  startOfDayInZone,
} from "@/features/calendar/data"

const MINUTES_PER_HOUR = 60
const MINUTES_PER_DAY = 24 * MINUTES_PER_HOUR

/** Maximum hours shown inside Home's compact live calendar preview. */
export const HOME_TIMELINE_MAX_HOURS = 5
/** Vertical scale of the Home calendar preview (pt per hour). */
export const HOME_TIMELINE_PX_PER_HOUR = 54
/** Minimum rendered height so even a 15–30 min event remains readable & tappable. */
export const HOME_TIMELINE_MIN_TILE_HEIGHT = 44
/** Minimum visual span (minutes) used for column packing of short/point events. */
const MIN_PACK_DURATION_MINUTES = 30

export interface HomeTimelineTile {
  event: CalendarEvent
  startMinute: number
  endMinute: number
  /** Clamped top offset in pt relative to the timeline canvas. */
  top: number
  /** Clamped height in pt (at least `HOME_TIMELINE_MIN_TILE_HEIGHT`). */
  height: number
  /** 0-based side-by-side column index within overlapping siblings. */
  column: number
  /** Total columns in this overlapping cluster (1 when uncontested). */
  columnCount: number
  /** True when the event continues past the preview's bottom hour. */
  continuesAfter: boolean
}

export interface HomeTimelineLayout {
  startHour: number
  endHour: number
  /** Hour gridlines from `startHour` through `endHour` inclusive. */
  hours: number[]
  /** Total height of the hour canvas in pt. */
  height: number
  /** Vertical offset in pt of the live "now" rule, or undefined if outside window. */
  nowTop: number | undefined
  /** Positioned event tiles inside the window. */
  tiles: HomeTimelineTile[]
  /** Remaining events today starting at or after `endHour:00`. */
  hiddenLaterCount: number
}

function minuteInDay(
  date: Date,
  dayStart: Date,
  dayEnd: Date,
  zone: string,
): number {
  if (date.getTime() <= dayStart.getTime()) return 0
  if (date.getTime() >= dayEnd.getTime()) return MINUTES_PER_DAY
  const hour = Number(formatInTimeZone(date, zone, "H"))
  const minute = Number(formatInTimeZone(date, zone, "m"))
  return hour * MINUTES_PER_HOUR + minute
}

/**
 * Compact duration label shared by Home's event tiles ("1h30", "2h", "45 min").
 * Returns undefined for zero-duration point events.
 */
export function formatEventDuration(
  startsAt: Date,
  endsAt: Date,
): string | undefined {
  const totalMinutes = Math.round(
    (endsAt.getTime() - startsAt.getTime()) / 60_000,
  )
  if (totalMinutes <= 0) return undefined
  const hours = Math.floor(totalMinutes / MINUTES_PER_HOUR)
  const minutes = totalMinutes % MINUTES_PER_HOUR
  if (hours === 0) return `${minutes} min`
  if (minutes === 0) return `${hours}h`
  return `${hours}h${String(minutes).padStart(2, "0")}`
}

type RawSlot = {
  event: CalendarEvent
  startMinute: number
  endMinute: number
  packEnd: number
  continuesAfter: boolean
}

function packOverlapColumns(
  slots: readonly RawSlot[],
): { slot: RawSlot; column: number; columnCount: number }[] {
  const results: { slot: RawSlot; column: number; columnCount: number }[] = []
  let clusterStart = 0

  while (clusterStart < slots.length) {
    // Gather all transitively overlapping slots into one connected cluster.
    let clusterEnd = clusterStart + 1
    let maxPackEnd = slots[clusterStart]!.packEnd
    while (
      clusterEnd < slots.length &&
      slots[clusterEnd]!.startMinute < maxPackEnd
    ) {
      maxPackEnd = Math.max(maxPackEnd, slots[clusterEnd]!.packEnd)
      clusterEnd += 1
    }

    const columnEnds: number[] = []
    const assigned: { slot: RawSlot; column: number }[] = []
    for (let i = clusterStart; i < clusterEnd; i += 1) {
      const slot = slots[i]!
      let col = columnEnds.findIndex((end) => end <= slot.startMinute)
      if (col === -1) {
        col = columnEnds.length
        columnEnds.push(slot.packEnd)
      } else {
        columnEnds[col] = slot.packEnd
      }
      assigned.push({ slot, column: col })
    }

    const columnCount = Math.max(1, columnEnds.length)
    for (const item of assigned) {
      results.push({ ...item, columnCount })
    }
    clusterStart = clusterEnd
  }

  return results
}

/**
 * Computes the compact proportional calendar slice for Home's "Rest of today"
 * preview: hour bounds, overlap-packed event tiles, and the current-time rule.
 */
export function buildHomeTimelineLayout(
  events: readonly CalendarEvent[],
  now: Date,
  zone: string,
): HomeTimelineLayout | undefined {
  if (events.length === 0) return undefined

  const dayStart = startOfDayInZone(now, zone)
  const dayEnd = addDaysInZone(dayStart, 1, zone)

  const normalized = events
    .map((event) => {
      const startMinute = minuteInDay(event.startsAt, dayStart, dayEnd, zone)
      const rawEnd = minuteInDay(event.endsAt, dayStart, dayEnd, zone)
      const endMinute = Math.max(startMinute, rawEnd)
      return { event, startMinute, endMinute }
    })
    .sort((a, b) => {
      const byStart = a.startMinute - b.startMinute
      return byStart === 0 ? a.event.id.localeCompare(b.event.id) : byStart
    })

  const firstStart = normalized[0]!.startMinute
  const lastEnd = normalized.reduce(
    (latest, item) => Math.max(latest, item.endMinute),
    firstStart + MIN_PACK_DURATION_MINUTES,
  )

  const startHour = Math.floor(firstStart / MINUTES_PER_HOUR)
  const rawEndHour = Math.min(
    24,
    Math.max(startHour + 1, Math.ceil(lastEnd / MINUTES_PER_HOUR)),
  )
  const endHour = Math.min(rawEndHour, startHour + HOME_TIMELINE_MAX_HOURS)
  const windowStartMin = startHour * MINUTES_PER_HOUR
  const windowEndMin = endHour * MINUTES_PER_HOUR

  const visibleSlots: RawSlot[] = []
  let hiddenLaterCount = 0

  for (const item of normalized) {
    if (item.startMinute >= windowEndMin) {
      hiddenLaterCount += 1
      continue
    }
    const clampedEnd = Math.min(item.endMinute, windowEndMin)
    const packEnd = Math.max(
      clampedEnd,
      Math.min(windowEndMin, item.startMinute + MIN_PACK_DURATION_MINUTES),
    )
    visibleSlots.push({
      event: item.event,
      startMinute: item.startMinute,
      endMinute: clampedEnd,
      packEnd,
      continuesAfter: item.endMinute > windowEndMin,
    })
  }

  const totalHours = Math.max(1, endHour - startHour)
  const height = totalHours * HOME_TIMELINE_PX_PER_HOUR
  const hours = Array.from(
    { length: totalHours + 1 },
    (_, index) => startHour + index,
  )

  const nowMinute = minuteInDay(now, dayStart, dayEnd, zone)
  const nowTop =
    nowMinute >= windowStartMin && nowMinute <= windowEndMin
      ? ((nowMinute - windowStartMin) / MINUTES_PER_HOUR) *
        HOME_TIMELINE_PX_PER_HOUR
      : undefined

  const packed = packOverlapColumns(visibleSlots)
  const tiles: HomeTimelineTile[] = packed.map(
    ({ slot, column, columnCount }) => {
      const rawTop =
        ((slot.startMinute - windowStartMin) / MINUTES_PER_HOUR) *
        HOME_TIMELINE_PX_PER_HOUR
      const rawHeight =
        ((slot.endMinute - slot.startMinute) / MINUTES_PER_HOUR) *
        HOME_TIMELINE_PX_PER_HOUR
      const tileHeight = Math.max(HOME_TIMELINE_MIN_TILE_HEIGHT, rawHeight)
      const top = Math.min(rawTop, Math.max(0, height - tileHeight))
      return {
        event: slot.event,
        startMinute: slot.startMinute,
        endMinute: slot.endMinute,
        top,
        height: Math.min(tileHeight, height),
        column,
        columnCount,
        continuesAfter: slot.continuesAfter,
      }
    },
  )

  return {
    startHour,
    endHour,
    hours,
    height,
    nowTop,
    tiles,
    hiddenLaterCount,
  }
}
