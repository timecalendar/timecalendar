import {
  addDaysInZone,
  type CalendarEvent,
  classifyTimedEventSupport,
  dayKey,
  dayKeyToDate,
  minuteOfDayInZone,
  startOfDayInZone,
  utcDayKey,
  zoneOffsetMinutes,
} from "@/features/calendar/data"

// Day-level selection runs on the DISPLAY zone's calendar (timezone design D4):
// day bounds are zone-midnight instants, timed events key on their zone day,
// and all-day events keep their floating UTC key. Only `greetingSelection`
// stays device-local (D7 — it is about where the user physically is).

const MS_PER_MINUTE = 60_000
const MINUTES_PER_DAY = 24 * 60

// The FIRST display day after today that `event` covers, if any. A multi-day
// event covers every day from its start through its last one (the day of its
// last instant for a timed event, the day before its exclusive end for an
// all-day one), so an event running on from today makes tomorrow active.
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

function subMinuteMs(instant: Date): number {
  return ((instant.getTime() % MS_PER_MINUTE) + MS_PER_MINUTE) % MS_PER_MINUTE
}

export interface WallClockSpan {
  startMinute: number
  endMinute: number
}

/**
 * The wall-clock minutes a timed event occupies on one display-zone day
 * [dayStart, dayEnd) — the same projection as the Calendar timeline
 * (`timeline-presentation.ts`): the start reads the zone's wall clock (a
 * midnight-gap day such as America/Santiago 2026-09-06 starts at minute 60),
 * a segment reaching the day's end ends at 24:00, and an end that crosses an
 * offset change is drawn on the wall clock it shows unless the fall-back fold
 * puts it before the start, where the real duration is drawn instead. A point
 * event spans zero minutes.
 */
export function wallClockSpanInDay(
  event: CalendarEvent,
  dayStart: Date,
  dayEnd: Date,
  zone: string,
): WallClockSpan {
  const segStart = new Date(
    Math.max(event.startsAt.getTime(), dayStart.getTime()),
  )
  const segEnd = new Date(Math.min(event.endsAt.getTime(), dayEnd.getTime()))
  const startMinute = minuteOfDayInZone(segStart, zone)
  if (segEnd.getTime() <= segStart.getTime()) {
    return { startMinute, endMinute: startMinute }
  }
  if (segEnd.getTime() === dayEnd.getTime()) {
    return { startMinute, endMinute: MINUTES_PER_DAY }
  }
  let end = Math.floor(
    (startMinute * MS_PER_MINUTE +
      subMinuteMs(segStart) +
      (segEnd.getTime() - segStart.getTime())) /
      MS_PER_MINUTE,
  )
  if (
    zoneOffsetMinutes(segStart, zone) !==
    zoneOffsetMinutes(new Date(segEnd.getTime() - 1), zone)
  ) {
    const wallEnd = minuteOfDayInZone(segEnd, zone)
    if (wallEnd > startMinute) end = wallEnd
  }
  return {
    startMinute,
    endMinute: Math.max(startMinute + 1, Math.min(MINUTES_PER_DAY, end)),
  }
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

export function remainingEvents(
  events: CalendarEvent[],
  now: Date,
): CalendarEvent[] {
  return events.filter((event) => event.allDay || event.endsAt > now)
}

// A timed event lasting 24 hours or more that crosses midnight goes to the
// all-day lane, exactly as on the Calendar (`classifyTimedEventSupport`):
// drawn on the timeline it would fill the whole day and hide everything else.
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

export interface NextActiveDay {
  day: Date
  events: CalendarEvent[]
  firstTimedStart: Date | undefined
}

export function nextActiveDay(
  events: CalendarEvent[],
  now: Date,
  zone: string,
): NextActiveDay | undefined {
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
  const dayEvents = eventsForDay(events, day, zone)
  // An event continuing from the day before starts, on THIS day, at the day's
  // start — never at its real (earlier-day) start.
  const firstTimed = splitDayEvents(dayEvents, zone).timed[0]
  return {
    day,
    events: dayEvents,
    firstTimedStart:
      firstTimed === undefined
        ? undefined
        : new Date(Math.max(firstTimed.startsAt.getTime(), day.getTime())),
  }
}

export type GreetingPeriod =
  | "early"
  | "morning"
  | "midday"
  | "afternoon"
  | "evening"
  | "night"

export interface GreetingSelection {
  period: GreetingPeriod
  weekend: boolean
  variant: 0 | 1
}

// Deliberately DEVICE-LOCAL (D7): good-morning/evening follows where the user
// physically is, not the display-timezone preference.
export function greetingSelection(now: Date): GreetingSelection {
  const hour = now.getHours()
  const period: GreetingPeriod =
    hour >= 5 && hour < 9
      ? "early"
      : hour >= 9 && hour < 12
        ? "morning"
        : hour >= 12 && hour < 14
          ? "midday"
          : hour >= 14 && hour < 18
            ? "afternoon"
            : hour >= 18 && hour < 22
              ? "evening"
              : "night"
  // The numeric YYYYMMDD of the device-local day (the former localDayKey hash).
  const hash =
    now.getFullYear() * 10000 + (now.getMonth() + 1) * 100 + now.getDate()
  return {
    period,
    weekend: now.getDay() === 0 || now.getDay() === 6,
    variant: (hash % 2) as 0 | 1,
  }
}

export type DayCaption =
  | { kind: "empty" | "finished" | "allDayOnly" }
  | { kind: "ongoing"; end: Date }
  | { kind: "singleFuture"; start: Date; end: Date }
  | { kind: "futureSpan"; start: Date; end: Date }

// `zone` is the display zone: a >= 24h cross-midnight timed event is placed in
// the all-day lane (see `isAllDayPlaced`), so it never drives the caption.
export function dayCaption(
  events: CalendarEvent[],
  now: Date,
  zone: string,
): DayCaption {
  if (events.length === 0) return { kind: "empty" }
  const timed = events.filter((event) => !isAllDayPlaced(event, zone))
  if (timed.length === 0) return { kind: "allDayOnly" }
  const ongoing = timed.find(
    (event) => event.startsAt <= now && event.endsAt > now,
  )
  if (ongoing !== undefined) return { kind: "ongoing", end: ongoing.endsAt }
  const future = timed.filter((event) => event.startsAt > now)
  if (future.length === 0) return { kind: "finished" }
  const first = future[0]!
  if (future.length === 1) {
    return { kind: "singleFuture", start: first.startsAt, end: first.endsAt }
  }
  const lastEnd = future.reduce(
    (latest, event) => (event.endsAt > latest ? event.endsAt : latest),
    first.endsAt,
  )
  return { kind: "futureSpan", start: first.startsAt, end: lastEnd }
}

export interface HourRange {
  startHour: number
  endHour: number
}

export function dynamicHourRange(
  events: CalendarEvent[],
  day: Date,
  zone: string,
): HourRange {
  const timed = events.filter((event) => !isAllDayPlaced(event, zone))
  if (timed.length === 0) return { startHour: 8, endHour: 18 }
  const dayStart = startOfDayInZone(day, zone)
  const dayEnd = addDaysInZone(dayStart, 1, zone)
  let startMinute = MINUTES_PER_DAY
  let endMinute = 0
  for (const event of timed) {
    const span = wallClockSpanInDay(event, dayStart, dayEnd, zone)
    startMinute = Math.min(startMinute, span.startMinute)
    endMinute = Math.max(endMinute, span.endMinute)
  }
  return {
    startHour: Math.floor(startMinute / 60),
    endHour: Math.max(
      Math.floor(startMinute / 60) + 1,
      Math.ceil(endMinute / 60),
    ),
  }
}
