// The agenda's pure day-grouping logic — the agenda analog of `layoutOverlaps`,
// 90%-gated, mirroring the Flutter `events_for_planning_view_helper` / `EventsByDay`.
// Pure: no React, no renderer, no @/db, no t() (grouping is calendar-day
// arithmetic over the day-key seam; formatting is format.ts's job).

import {
  type EpochDay,
  epochDayKey,
  epochDayOfInstant,
  epochDayOfKey,
  epochDayStart,
} from "./epoch-day"
import { type CalendarEvent } from "./types"

export interface AgendaDay {
  /** The display zone's civil day, YYYY-MM-DD. */
  key: string
  /** The instant of the display zone's midnight for the bucket's calendar day. */
  day: Date
  events: CalendarEvent[]
}

/** Civil-day bounds of the agenda window: `fromDay` inclusive, `toDay` exclusive. */
export interface AgendaWindow {
  fromDay: string
  toDay: string
}

// A malformed or runaway event (a year-long "term" block) must not explode the
// list: one event projects onto at most this many civil days.
const MAX_EVENT_DAYS = 366

// The civil days an event covers, as [first, last] inclusive epoch days.
// - date-only events are floating civil days: [startDay, endDay) — never the
//   UTC-midnight `startsAt`, which a negative-offset zone reads as the day before.
// - timed events cover every display-zone day their instant span touches; the
//   exclusive end means an event ending exactly at midnight stays on its last day.
function coveredDays(
  event: CalendarEvent,
  zone: string,
): [first: EpochDay, last: EpochDay] {
  if (event.kind === "date-only") {
    const first = epochDayOfKey(event.startDay)
    const last = Math.max(first, epochDayOfKey(event.endDay) - 1)
    return [first, Math.min(last, first + MAX_EVENT_DAYS - 1)]
  }
  const first = epochDayOfInstant(event.startsAt, zone)
  const lastInstant =
    event.endsAt.getTime() > event.startsAt.getTime()
      ? new Date(event.endsAt.getTime() - 1)
      : event.startsAt
  const last = Math.max(first, epochDayOfInstant(lastInstant, zone))
  return [first, Math.min(last, first + MAX_EVENT_DAYS - 1)]
}

// Within a day: all-day (date-only) events first, then by start instant, with a
// stable id tie-break (mirroring overlap-layout for determinism). A timed event
// continuing from a previous day starts earlier, so it leads the timed events.
function compareWithinDay(a: CalendarEvent, b: CalendarEvent): number {
  if (a.kind !== b.kind) return a.kind === "date-only" ? -1 : 1
  if (a.kind === "timed") {
    const byStart = a.startsAt.getTime() - b.startsAt.getTime()
    if (byStart !== 0) return byStart
  }
  return a.id.localeCompare(b.id)
}

// Group flat events into per-display-zone-calendar-day buckets, each sorted
// (see compareWithinDay), buckets ascending by day. Empty input → []. A multi-day
// event appears under every day it covers, so the Agenda shows it on day 2, 3…
// too — not the Flutter `endsAt`-carry quirk. When a window is given, days
// outside [fromDay, toDay) are dropped.
export function groupEventsByDay(
  events: readonly CalendarEvent[],
  zone: string,
  window?: AgendaWindow,
): AgendaDay[] {
  const windowFirst =
    window === undefined ? -Infinity : epochDayOfKey(window.fromDay)
  const windowEnd =
    window === undefined ? Infinity : epochDayOfKey(window.toDay)

  const buckets = new Map<EpochDay, CalendarEvent[]>()
  for (const event of events) {
    const [first, last] = coveredDays(event, zone)
    for (
      let day = Math.max(first, windowFirst);
      day <= last && day < windowEnd;
      day += 1
    ) {
      const bucket = buckets.get(day)
      if (bucket) bucket.push(event)
      else buckets.set(day, [event])
    }
  }

  return [...buckets.entries()]
    .sort(([a], [b]) => a - b)
    .map(([day, bucket]) => ({
      key: epochDayKey(day),
      day: epochDayStart(day, zone),
      events: bucket.sort(compareWithinDay),
    }))
}
