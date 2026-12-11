import {
  addDays,
  DAYS_PER_WEEK,
  isSameDay,
  MINUTES_PER_DAY,
  minutesFromDayStart,
  startOfDay,
} from "./dates.ts"
import type { TimetableEvent } from "./types.ts"

/** Default visible window of the desktop time grid: 07:30 → 20:30. */
export const DEFAULT_GRID_START_MINUTE = 7 * 60 + 30
export const DEFAULT_GRID_END_MINUTE = 20 * 60 + 30
const GRID_STEP_MINUTES = 30
/** Shortest drawn duration, so a zero-length event still gets a block. */
export const MIN_EVENT_MINUTES = 15

const MS_PER_DAY = MINUTES_PER_DAY * 60_000

/**
 * Whether an event is drawn in the all-day lane rather than the time grid:
 * all-day events, and — as in the app — timed events lasting 24 hours or more
 * that cross midnight, which would otherwise fill whole columns.
 */
export function isAllDayLane(event: TimetableEvent): boolean {
  if (event.allDay) return true
  const duration = event.end.getTime() - event.start.getTime()
  return (
    duration >= MS_PER_DAY &&
    !isSameDay(event.start, new Date(event.end.getTime() - 1))
  )
}

export function overlapsRange(
  event: TimetableEvent,
  rangeStart: Date,
  rangeEnd: Date,
): boolean {
  const start = event.start.getTime()
  const end = Math.max(event.end.getTime(), start + 1)
  return start < rangeEnd.getTime() && end > rangeStart.getTime()
}

export function eventsInRange(
  events: readonly TimetableEvent[],
  rangeStart: Date,
  rangeEnd: Date,
): TimetableEvent[] {
  return events.filter((event) => overlapsRange(event, rangeStart, rangeEnd))
}

export function eventsOnDay(
  events: readonly TimetableEvent[],
  day: Date,
): TimetableEvent[] {
  const dayStart = startOfDay(day)
  return eventsInRange(events, dayStart, addDays(dayStart, 1))
}

export function weekDays(weekStart: Date): Date[] {
  return Array.from({ length: DAYS_PER_WEEK }, (_, index) =>
    addDays(weekStart, index),
  )
}

/**
 * Monday–Friday, plus Saturday when the week has a Saturday event, plus
 * Saturday *and* Sunday when it has a Sunday event (so columns stay contiguous).
 */
export function visibleWeekDays(
  weekStart: Date,
  weekEvents: readonly TimetableEvent[],
): Date[] {
  const days = weekDays(weekStart)
  const hasSunday = eventsOnDay(weekEvents, days[6]).length > 0
  const hasSaturday = hasSunday || eventsOnDay(weekEvents, days[5]).length > 0
  return days.slice(0, hasSunday ? 7 : hasSaturday ? 6 : 5)
}

export type DaySegment = {
  event: TimetableEvent
  /** Minutes from the day's local midnight, clipped to [0, 1440]. */
  startMinute: number
  endMinute: number
}

/** The part of a timed event that falls on `day`, or null. */
export function segmentOnDay(
  event: TimetableEvent,
  day: Date,
): DaySegment | null {
  if (isAllDayLane(event)) return null
  const rawStart = minutesFromDayStart(event.start, day)
  const rawEnd = Math.max(
    minutesFromDayStart(event.end, day),
    rawStart + MIN_EVENT_MINUTES,
  )
  if (rawEnd <= 0 || rawStart >= MINUTES_PER_DAY) return null
  const startMinute = Math.max(0, rawStart)
  const endMinute = Math.min(MINUTES_PER_DAY, rawEnd)
  return { event, startMinute, endMinute }
}

export type GridBounds = { startMinute: number; endMinute: number }

/**
 * The visible time window for a week: 07:30–20:30, widened to the nearest
 * half hour around any timed event that starts earlier or ends later.
 */
export function gridBounds(
  weekStart: Date,
  weekEvents: readonly TimetableEvent[],
): GridBounds {
  let startMinute = DEFAULT_GRID_START_MINUTE
  let endMinute = DEFAULT_GRID_END_MINUTE
  for (const day of weekDays(weekStart)) {
    for (const event of weekEvents) {
      const segment = segmentOnDay(event, day)
      if (!segment) continue
      startMinute = Math.min(startMinute, segment.startMinute)
      endMinute = Math.max(endMinute, segment.endMinute)
    }
  }
  return {
    startMinute:
      Math.floor(startMinute / GRID_STEP_MINUTES) * GRID_STEP_MINUTES,
    endMinute: Math.ceil(endMinute / GRID_STEP_MINUTES) * GRID_STEP_MINUTES,
  }
}

export type PositionedSegment = DaySegment & {
  /** Zero-based column inside its overlap cluster. */
  column: number
  /** Number of columns of the overlap cluster. */
  columns: number
  /** How many columns the block spans (≥ 1), widening into free space. */
  span: number
}

const overlaps = (a: DaySegment, b: DaySegment) =>
  a.startMinute < b.endMinute && b.startMinute < a.endMinute

/**
 * Side-by-side layout of one day's timed events.
 *
 * Events are grouped into clusters of transitively overlapping events; each
 * cluster is split into the fewest columns that keep overlapping events apart
 * (greedy first-fit by start time), and every block then widens to the right
 * over columns that are free for its whole duration.
 */
export function layoutDay(
  events: readonly TimetableEvent[],
  day: Date,
): PositionedSegment[] {
  const segments = events
    .map((event) => segmentOnDay(event, day))
    .filter((segment): segment is DaySegment => segment !== null)
    .sort(
      (a, b) =>
        a.startMinute - b.startMinute ||
        b.endMinute - a.endMinute ||
        a.event.title.localeCompare(b.event.title) ||
        a.event.uid.localeCompare(b.event.uid),
    )

  const positioned: PositionedSegment[] = []
  let cluster: PositionedSegment[] = []
  let columnEnds: number[] = []
  let clusterEnd = Number.NEGATIVE_INFINITY

  const closeCluster = () => {
    const columns = columnEnds.length
    for (const item of cluster) {
      item.columns = columns
      let span = 1
      while (
        item.column + span < columns &&
        !cluster.some(
          (other) =>
            other.column === item.column + span && overlaps(other, item),
        )
      ) {
        span++
      }
      item.span = span
      positioned.push(item)
    }
    cluster = []
    columnEnds = []
  }

  for (const segment of segments) {
    if (segment.startMinute >= clusterEnd) closeCluster()
    let column = columnEnds.findIndex((end) => end <= segment.startMinute)
    if (column === -1) {
      column = columnEnds.length
      columnEnds.push(segment.endMinute)
    } else {
      columnEnds[column] = segment.endMinute
    }
    cluster.push({ ...segment, column, columns: 1, span: 1 })
    clusterEnd =
      cluster.length === 1
        ? segment.endMinute
        : Math.max(clusterEnd, segment.endMinute)
  }
  closeCluster()

  return positioned
}
