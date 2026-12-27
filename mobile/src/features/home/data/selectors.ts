import {
  addDaysInZone,
  type CalendarEvent,
  classifyTimedEventSupport,
  dayKey,
  dayKeyToDate,
  startOfDayInZone,
  utcDayKey,
} from "@/features/calendar/data"

// Day-level selection runs on the DISPLAY zone's calendar (timezone design D4):
// day bounds are zone-midnight instants, timed events key on their zone day,
// and all-day events keep their floating UTC key.

const MS_PER_MINUTE = 60_000

// The FIRST display day after today that `event` covers, if any. A multi-day
// event covers every day from its start through its last one (the day of its
// last instant for a timed event, the day before its exclusive end for an
// all-day one), so a night event running on from today makes tomorrow active.
function firstFutureDayKey(
  event: CalendarEvent,
  todayKey: string,
  tomorrowKey: string,
  zone: string,
): string | undefined {
  const point = event.endsAt.getTime() <= event.startsAt.getTime()
  const lastInstant = new Date(event.endsAt.getTime() - 1)
  const startKey = event.allDay
    ? utcDayKey(event.startsAt)
    : dayKey(event.startsAt, zone)
  const lastKey = point
    ? startKey
    : event.allDay
      ? utcDayKey(lastInstant)
      : dayKey(lastInstant, zone)
  if (startKey > todayKey) return startKey
  return lastKey > todayKey ? tomorrowKey : undefined
}

function isPointEvent(event: CalendarEvent): boolean {
  return event.startsAt.getTime() === event.endsAt.getTime()
}

export function eventsForDay(
  events: CalendarEvent[],
  day: Date,
  zone: string,
): CalendarEvent[] {
  const dayStart = startOfDayInZone(day, zone)
  const dayEnd = addDaysInZone(dayStart, 1, zone)
  const floatingKey = dayKey(dayStart, zone)
  return events
    .filter((event) =>
      event.allDay
        ? utcDayKey(event.startsAt) <= floatingKey &&
          utcDayKey(event.endsAt) > floatingKey
        : event.startsAt < dayEnd &&
          // A zero-duration point event at exactly the day's start belongs
          // to this day, as on the Calendar timeline.
          (event.endsAt > dayStart ||
            (isPointEvent(event) && event.startsAt >= dayStart)),
    )
    .sort((a, b) => {
      const byStart = a.startsAt.getTime() - b.startsAt.getTime()
      return byStart === 0 ? a.id.localeCompare(b.id) : byStart
    })
}

// A timed event lasting 24 hours or more that crosses midnight goes to the
// all-day lane, exactly as on the Calendar (`classifyTimedEventSupport`):
// listed with the times of its first and last day it would read as two events.
function isAllDayPlaced(event: CalendarEvent, zone: string): boolean {
  if (event.allDay) return true
  const support = classifyTimedEventSupport(event, zone)
  return support.supported && support.placement === "all-day"
}

export function splitDayEvents(
  events: CalendarEvent[],
  zone: string,
): {
  allDay: CalendarEvent[]
  timed: CalendarEvent[]
} {
  const allDay: CalendarEvent[] = []
  const timed: CalendarEvent[] = []
  for (const event of events) {
    if (isAllDayPlaced(event, zone)) allDay.push(event)
    else timed.push(event)
  }
  return { allDay, timed }
}

export interface DayCounts {
  /** Timed timetable (synced) events that still take place. */
  classes: number
  /** Timed personal events that still take place. */
  personal: number
}

/**
 * What a day summary counts: its timed events, canceled ones left out (a
 * canceled class does not take place). Synced events are the timetable's
 * classes; personal events are the student's own.
 */
export function dayCounts(timed: readonly CalendarEvent[]): DayCounts {
  let classes = 0
  let personal = 0
  for (const event of timed) {
    if (event.canceled) continue
    if (event.identity.source === "personal") personal += 1
    else classes += 1
  }
  return { classes, personal }
}

export interface FinishedSplit {
  finished: CalendarEvent[]
  remaining: CalendarEvent[]
}

/** Timed events already over at `now`, and those still ahead or running. */
export function splitFinished(
  timed: readonly CalendarEvent[],
  now: Date,
): FinishedSplit {
  const finished: CalendarEvent[] = []
  const remaining: CalendarEvent[] = []
  for (const event of timed) {
    if (event.endsAt <= now) finished.push(event)
    else remaining.push(event)
  }
  return { finished, remaining }
}

export type AgendaFocus =
  | {
      kind: "live"
      event: CalendarEvent
      /** The elapsed share of the event, 0–1. */
      elapsed: number
      minutesLeft: number
    }
  | { kind: "next"; event: CalendarEvent; minutesUntil: number }

function minutesBetween(from: Date, to: Date): number {
  return Math.ceil((to.getTime() - from.getTime()) / MS_PER_MINUTE)
}

/**
 * The timed event that answers "where do I need to be": the one running now,
 * else the next one to start. Canceled events never take the focus; among
 * overlapping candidates the earliest start (then id) wins.
 */
export function agendaFocus(
  timed: readonly CalendarEvent[],
  now: Date,
): AgendaFocus | undefined {
  const byStart = timed
    .filter((event) => !event.canceled)
    .sort((a, b) => {
      const order = a.startsAt.getTime() - b.startsAt.getTime()
      return order === 0 ? a.id.localeCompare(b.id) : order
    })
  const live = byStart.find(
    (event) => event.startsAt <= now && event.endsAt > now,
  )
  if (live !== undefined) {
    const duration = live.endsAt.getTime() - live.startsAt.getTime()
    return {
      kind: "live",
      event: live,
      elapsed: (now.getTime() - live.startsAt.getTime()) / duration,
      minutesLeft: minutesBetween(now, live.endsAt),
    }
  }
  const next = byStart.find((event) => event.startsAt > now)
  if (next === undefined) return undefined
  return {
    kind: "next",
    event: next,
    minutesUntil: minutesBetween(now, next.startsAt),
  }
}

/**
 * The last day a today event of the all-day lane covers, when it runs past
 * today: Home then says until when it lasts, and says it only once.
 */
export function lastSpannedDay(
  event: CalendarEvent,
  now: Date,
  zone: string,
): Date | undefined {
  if (event.endsAt.getTime() <= event.startsAt.getTime()) return undefined
  const lastInstant = new Date(event.endsAt.getTime() - 1)
  const lastKey = event.allDay
    ? utcDayKey(lastInstant)
    : dayKey(lastInstant, zone)
  return lastKey > dayKey(now, zone) ? dayKeyToDate(lastKey, zone) : undefined
}

export interface NextActiveDay {
  day: Date
  events: CalendarEvent[]
  counts: DayCounts
  /** The day's first timed event that takes place (canceled ones skipped). */
  firstTimed: CalendarEvent | undefined
  /** When that day's timed schedule starts and ends, clamped to the day. */
  firstTimedStart: Date | undefined
  lastTimedEnd: Date | undefined
}

/**
 * The first day after today that brings something. An all-day event that is
 * already on today (a holiday, an internship) brings nothing new: it neither
 * makes a day active nor is listed again on it.
 */
export function nextActiveDay(
  allEvents: CalendarEvent[],
  now: Date,
  zone: string,
): NextActiveDay | undefined {
  const alreadyShown = new Set(
    splitDayEvents(eventsForDay(allEvents, now, zone), zone).allDay,
  )
  const events = allEvents.filter((event) => !alreadyShown.has(event))
  const todayKey = dayKey(now, zone)
  const tomorrowKey = dayKey(
    addDaysInZone(startOfDayInZone(now, zone), 1, zone),
    zone,
  )
  let firstKey: string | undefined
  for (const event of events) {
    const key = firstFutureDayKey(event, todayKey, tomorrowKey, zone)
    if (key !== undefined && (firstKey === undefined || key < firstKey)) {
      firstKey = key
    }
  }
  if (firstKey === undefined) return undefined
  const day = dayKeyToDate(firstKey, zone)
  const dayEnd = addDaysInZone(day, 1, zone)
  const dayEvents = eventsForDay(events, day, zone)
  const timed = splitDayEvents(dayEvents, zone).timed
  const held = timed.filter((event) => !event.canceled)
  const firstTimed = held[0]
  const lastEnd = held.reduce<Date | undefined>(
    (latest, event) =>
      latest === undefined || event.endsAt > latest ? event.endsAt : latest,
    undefined,
  )
  // An event continuing from the day before starts, on THIS day, at the day's
  // start — never at its real (earlier-day) start; one running on past
  // midnight ends, on this day, at the day's end.
  return {
    day,
    events: dayEvents,
    counts: dayCounts(timed),
    firstTimed,
    firstTimedStart:
      firstTimed === undefined
        ? undefined
        : new Date(Math.max(firstTimed.startsAt.getTime(), day.getTime())),
    lastTimedEnd:
      lastEnd === undefined
        ? undefined
        : new Date(Math.min(lastEnd.getTime(), dayEnd.getTime())),
  }
}

/** The shortest gap between two events that Home names as free time. */
export const FREE_GAP_MIN_MINUTES = 60

/**
 * The free time before each listed event that opens a long enough gap, keyed
 * by that event's id, in minutes. `events` are the rows as listed (start
 * order); canceled events neither open nor close a gap (a canceled class is
 * free time), and overlapping events close none. A gap that has already begun
 * at `now` is left out: the focus pill ("Starts in…") speaks for it.
 */
export function freeGaps(
  events: readonly CalendarEvent[],
  now: Date,
  minMinutes: number = FREE_GAP_MIN_MINUTES,
): Map<string, number> {
  const gaps = new Map<string, number>()
  let busyUntil: Date | undefined
  for (const event of events) {
    if (event.canceled) continue
    if (busyUntil !== undefined && busyUntil >= now) {
      const minutes = Math.floor(
        (event.startsAt.getTime() - busyUntil.getTime()) / MS_PER_MINUTE,
      )
      if (minutes >= minMinutes) gaps.set(event.id, minutes)
    }
    if (busyUntil === undefined || event.endsAt > busyUntil) {
      busyUntil = event.endsAt
    }
  }
  return gaps
}

/** How many of the next active day's events Home lists before deferring. */
export const NEXT_DAY_PREVIEW_MAX = 5

export interface NextDayPreview {
  /** The listed all-day items, then the listed timed events in start order. */
  allDay: CalendarEvent[]
  timed: CalendarEvent[]
  /** The events left for the Calendar. */
  hidden: number
}

/**
 * The next active day's events as Home lists them once today is done: all of
 * them up to the cap, else one fewer than the cap, so a "more" row never
 * stands in for a single event. All-day items come first, as on today.
 */
export function nextDayPreview(
  nextDay: Pick<NextActiveDay, "events">,
  zone: string,
  max: number = NEXT_DAY_PREVIEW_MAX,
): NextDayPreview {
  const { allDay, timed } = splitDayEvents(nextDay.events, zone)
  const total = allDay.length + timed.length
  const limit = total <= max ? total : max - 1
  const listedAllDay = allDay.slice(0, limit)
  const listedTimed = timed.slice(0, limit - listedAllDay.length)
  return {
    allDay: listedAllDay,
    timed: listedTimed,
    hidden: total - listedAllDay.length - listedTimed.length,
  }
}
