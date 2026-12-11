import { formatInTimeZone, fromZonedTime } from "date-fns-tz"

import { createLruCache } from "./lru-cache"

const DAY_KEY_FORMATTERS = createLruCache<string, Intl.DateTimeFormat>(16)
const MINUTE_FORMATTERS = createLruCache<string, Intl.DateTimeFormat>(16)
const OFFSET_FORMATTERS = createLruCache<string, Intl.DateTimeFormat>(16)
// Caches resolved day-start instants (`${zone}\0${key}` -> epoch ms) across
// calendar page presentation, home selectors, and tasks bucketing. Returns a
// fresh `Date` per call so callers never alias mutable Date instances.
const DAY_START_MS_CACHE = createLruCache<string, number>(256)

function buildDayKeyFormatter(zone: string): Intl.DateTimeFormat {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: zone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  })
}

function buildMinuteFormatter(zone: string): Intl.DateTimeFormat {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: zone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  })
}

function buildOffsetFormatter(zone: string): Intl.DateTimeFormat {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: zone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  })
}

// The display-zone calendar day of an instant as a `YYYY-MM-DD` string — the
// machine day-key for TIMED events (NOT locale-aware display; formatting is
// `format.ts`'s job). Zone-aware so a 23:30 instant keys on the DISPLAY zone's
// own day, wherever the device is. Shared by the agenda's per-day bucketing
// (`groupEventsByDay`), the calendar grid's `initialDate`, and the home
// selectors — every "which display day is this" question.
export function dayKey(date: Date, zone: string): string {
  const formatter = DAY_KEY_FORMATTERS.getOrCreate(zone, () =>
    buildDayKeyFormatter(zone),
  )
  let year = ""
  let month = ""
  let day = ""
  for (const part of formatter.formatToParts(date)) {
    if (part.type === "year") year = part.value
    else if (part.type === "month") month = part.value
    else if (part.type === "day") day = part.value
  }
  return `${year.padStart(4, "0")}-${month}-${day}`
}

const DAY_KEY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/

// The instant a day-key's day BEGINS in the display zone — its midnight, or, in a
// zone whose DST gap starts at midnight (America/Santiago, Africa/Cairo,
// America/Havana), its 01:00: that day has no 00:00 and starts when the clock
// jumps. A zone whose fall-back fold lands on midnight (Atlantic/Azores) starts
// the day at the FIRST of its two midnights. A non-existent date (e.g. 2026-02-31) yields an Invalid Date, which is
// how `parseFocusDate` rejects it.
function computeDayKeyStartMs(key: string, zone: string): number {
  const midnight = fromZonedTime(`${key}T00:00:00`, zone)
  if (Number.isNaN(midnight.getTime())) return Number.NaN
  if (dayKey(midnight, zone) === key) {
    // A fall-back fold AT midnight (Atlantic/Azores, 2026-10-25: 01:00 → 00:00)
    // shows 00:00 twice; `fromZonedTime` resolves the ambiguous wall time to the
    // SECOND occurrence. The instant just before it still reads as this day, so
    // step back by the offset delta to the first midnight — the day's true start.
    const justBefore = new Date(midnight.getTime() - 1)
    if (dayKey(justBefore, zone) === key) {
      const foldMinutes =
        zoneOffsetMinutes(justBefore, zone) - zoneOffsetMinutes(midnight, zone)
      return midnight.getTime() - foldMinutes * 60_000
    }
    return midnight.getTime()
  }
  return fromZonedTime(`${key}T01:00:00`, zone).getTime()
}

export function dayKeyToDate(key: string, zone: string): Date {
  if (!DAY_KEY_PATTERN.test(key)) return new Date(Number.NaN)
  const ms = DAY_START_MS_CACHE.getOrCreate(`${zone}\0${key}`, () =>
    computeDayKeyStartMs(key, zone),
  )
  return new Date(ms)
}

// The instant the display zone's day containing `date` begins.
export function startOfDayInZone(date: Date, zone: string): Date {
  return dayKeyToDate(dayKey(date, zone), zone)
}

/** A `YYYY-MM-DD` key moved by whole civil days — pure calendar arithmetic. */
export function shiftDayKey(key: string, days: number): string {
  const match = DAY_KEY_PATTERN.exec(key)
  if (match === null) throw new RangeError(`Invalid day key: ${key}`)
  const [, year, month, day] = match.map(Number) as [
    number,
    number,
    number,
    number,
  ]
  return new Date(Date.UTC(year, month - 1, day + days))
    .toISOString()
    .slice(0, 10)
}

// Shift by whole calendar days on the zone's wall clock. Pure key arithmetic +
// a re-interpretation in the zone, so neither the DEVICE zone's DST rules nor an
// offset change in the display zone can drift the result: a day start maps to
// the target day's start (even across a midnight DST gap), any other instant
// keeps its wall-clock time on the target day.
export function addDaysInZone(date: Date, days: number, zone: string): Date {
  const key = dayKey(date, zone)
  const target = shiftDayKey(key, days)
  if (date.getTime() === dayKeyToDate(key, zone).getTime()) {
    return dayKeyToDate(target, zone)
  }
  const wallTime = formatInTimeZone(date, zone, "HH:mm:ss.SSS")
  const shifted = fromZonedTime(`${target}T${wallTime}`, zone)
  if (dayKey(shifted, zone) === target) return shifted
  // The wall time falls inside a midnight DST gap (Atlantic/Azores 2026-03-29,
  // America/Santiago 2026-09-06: 00:00–00:59 never exist) and resolved onto
  // the previous day. Keep the time's offset past midnight from the target
  // day's real start (00:30 → 01:30, like Temporal's "compatible"), so the
  // result always lands on `target`.
  const start = dayKeyToDate(target, zone)
  const [hours, minutes, rest] = wallTime.split(":").map(Number) as [
    number,
    number,
    number,
  ]
  const offset = ((hours * 60 + minutes) * 60 + rest) * 1000
  const forward = new Date(start.getTime() + Math.round(offset))
  return dayKey(forward, zone) === target ? forward : start
}

// The instant of `hour` o'clock (wall clock) on `day`'s zone calendar day.
export function atHourInZone(day: Date, hour: number, zone: string): Date {
  const key = dayKey(day, zone)
  if (hour === 0) return dayKeyToDate(key, zone)
  return fromZonedTime(`${key}T${String(hour).padStart(2, "0")}:00:00`, zone)
}

// The zone wall-clock minute-of-day of an instant (bucketing/positioning math;
// display formatting stays in format.ts). Read straight from `Intl` in the
// display zone — never through a device-local proxy Date, whose fields follow
// the DEVICE's DST rules and shift by an hour when the device sits in another
// zone across a transition (a New York phone showing Paris on March 8).
export function minuteOfDayInZone(date: Date, zone: string): number {
  const formatter = MINUTE_FORMATTERS.getOrCreate(zone, () =>
    buildMinuteFormatter(zone),
  )
  let hour = 0
  let minute = 0
  for (const part of formatter.formatToParts(date)) {
    if (part.type === "hour") hour = Number(part.value) % 24
    else if (part.type === "minute") minute = Number(part.value)
  }
  return hour * 60 + minute
}

// The zone's UTC offset in minutes at an instant. `date-fns-tz`'s
// `getTimezoneOffset` reads the Date's device-local fields as the zone's wall
// clock, so it answers for a different instant outside UTC (lint L11).
export function zoneOffsetMinutes(instant: Date, zone: string): number {
  const formatter = OFFSET_FORMATTERS.getOrCreate(zone, () =>
    buildOffsetFormatter(zone),
  )
  let year = 0
  let month = 1
  let day = 1
  let hour = 0
  let minute = 0
  let second = 0
  for (const part of formatter.formatToParts(instant)) {
    if (part.type === "year") year = Number(part.value)
    else if (part.type === "month") month = Number(part.value)
    else if (part.type === "day") day = Number(part.value)
    else if (part.type === "hour") hour = Number(part.value) % 24
    else if (part.type === "minute") minute = Number(part.value)
    else if (part.type === "second") second = Number(part.value)
  }
  const zonedUtcMs = Date.UTC(year, month - 1, day, hour, minute, second)
  const instantSecondMs = Math.floor(instant.getTime() / 1000) * 1000
  const offset = Math.round((zonedUtcMs - instantSecondMs) / 60_000)
  return offset === 0 ? 0 : offset
}

// The UTC calendar day of a `Date` as `YYYY-MM-DD` — the all-day key. An all-day
// event is a FLOATING date (May 25 is May 25 in every timezone), stored as UTC
// midnight; keying it off a zone's day would shift it a day for a UTC-negative
// zone. So the grid all-day lane reads the day off UTC, not the display zone
// (the timed grid keys on the display zone — `dayKey`). Mirrors the all-day
// formatting in `format.ts`.
export function utcDayKey(date: Date): string {
  const year = date.getUTCFullYear()
  const month = String(date.getUTCMonth() + 1).padStart(2, "0")
  const day = String(date.getUTCDate()).padStart(2, "0")
  return `${year}-${month}-${day}`
}
