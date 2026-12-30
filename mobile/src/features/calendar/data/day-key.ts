import { formatInTimeZone, fromZonedTime } from "date-fns-tz"

import { createDateTimeFormatCache } from "./intl-cache"
import { createLruCache } from "./lru-cache"

// Two instants for each class of a full year, and some room.
const KEPT_DAYS = 4096
const DAY_MS = 86_400_000
const DAY_KEYS = createLruCache<string, string>(KEPT_DAYS)
const DAY_STARTS = createLruCache<string, number>(KEPT_DAYS)
// The same for the two readings a calendar page needs for each of its classes: a
// change of one class builds the page again.
const MINUTES_OF_DAY = createLruCache<string, number>(KEPT_DAYS)
const ZONE_OFFSETS = createLruCache<string, number>(KEPT_DAYS)
// Bounded day-granularity offset cache: stores the constant UTC offset in
// minutes when a UTC day has no DST transition, or `null` on transition days
// (which fall back to exact instant lookup in ZONE_OFFSETS).
const DAY_OFFSETS = createLruCache<string, number | null>(KEPT_DAYS)
const OFFSET_FORMATTERS = createDateTimeFormatCache(16)

function offsetFormatter(zone: string): Intl.DateTimeFormat {
  return OFFSET_FORMATTERS.get(zone, "en-US", {
    timeZone: zone,
    hour: "numeric",
    timeZoneName: "longOffset",
  })
}

// The display-zone calendar day of an instant as a `YYYY-MM-DD` string — the
// machine day-key for TIMED events (NOT locale-aware display; formatting is
// `format.ts`'s job). Zone-aware so a 23:30 instant keys on the DISPLAY zone's
// own day, wherever the device is. Shared by the agenda's per-day bucketing
// (`groupEventsByDay`), the calendar grid's `initialDate`, and the home
// selectors — every "which display day is this" question.
//
// Kept, because the zone arithmetic is slow on a phone and the Agenda asks for the
// days of all its events again at each change of one of them.
export function dayKey(date: Date, zone: string): string {
  return DAY_KEYS.getOrCreate(`${zone}|${date.getTime()}`, () =>
    formatInTimeZone(date, zone, "yyyy-MM-dd"),
  )
}

const DAY_KEY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/

// The instant a day-key's day BEGINS in the display zone — its midnight, or, in a
// zone whose DST gap starts at midnight (America/Santiago, Africa/Cairo,
// America/Havana), its 01:00: that day has no 00:00 and starts when the clock
// jumps. A zone whose fall-back fold lands on midnight (Atlantic/Azores) starts
// the day at the FIRST of its two midnights. A non-existent date (e.g. 2026-02-31) yields an Invalid Date, which is
// how `parseFocusDate` rejects it.
export function dayKeyToDate(key: string, zone: string): Date {
  // A new Date each time: a caller may change the one it gets.
  return new Date(
    DAY_STARTS.getOrCreate(`${zone}|${key}`, () =>
      findDayStart(key, zone).getTime(),
    ),
  )
}

function parseDayKeyParts(key: string): [number, number, number] | null {
  const match = DAY_KEY_PATTERN.exec(key)
  if (match === null) return null
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const probe = new Date(Date.UTC(year, month - 1, day))
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() !== month - 1 ||
    probe.getUTCDate() !== day
  ) {
    return null
  }
  return [year, month, day]
}

/**
 * Converts a civil wall-clock time (`YYYY-MM-DD`, `hour`, `minute`) in `zone`
 * to its UTC instant using cached zone offsets. Returns an Invalid Date for
 * non-existent calendar dates.
 */
export function zonedWallTimeToDate(
  key: string,
  hour: number,
  minute: number,
  zone: string,
): Date {
  const parts = parseDayKeyParts(key)
  if (parts === null) return new Date(Number.NaN)
  const [year, month, day] = parts
  const utcGuessMs = Date.UTC(year, month - 1, day, hour, minute, 0, 0)
  const offset1 = zoneOffsetMinutes(new Date(utcGuessMs), zone)
  const candidate1 = utcGuessMs - offset1 * 60_000
  const offset2 = zoneOffsetMinutes(new Date(candidate1), zone)
  if (offset2 === offset1) return new Date(candidate1)
  const candidate2 = utcGuessMs - offset2 * 60_000
  const offset3 = zoneOffsetMinutes(new Date(candidate2), zone)
  if (offset3 === offset2) return new Date(candidate2)
  // Wall time sits inside a spring-forward gap: advance past the gap using the
  // pre-gap (smaller) offset, matching `fromZonedTime` / Temporal "compatible".
  const preGapOffset = Math.min(offset1, offset2)
  return new Date(utcGuessMs - preGapOffset * 60_000)
}

function findDayStart(key: string, zone: string): Date {
  const midnight = zonedWallTimeToDate(key, 0, 0, zone)
  if (Number.isNaN(midnight.getTime())) return midnight
  // A fall-back fold AT midnight (e.g. Atlantic/Azores 2026-10-25: 01:00 → 00:00)
  // shows 00:00 twice. If `midnight` landed on the second occurrence, the instant
  // just before it has a larger offset and still reads as `key`; step back to the
  // first midnight — the day's true start.
  const justBefore = new Date(midnight.getTime() - 1)
  const offsetBefore = zoneOffsetMinutes(justBefore, zone)
  const offsetAt = zoneOffsetMinutes(midnight, zone)
  if (offsetBefore > offsetAt) {
    const earlier = new Date(
      midnight.getTime() - (offsetBefore - offsetAt) * 60_000,
    )
    if (
      zoneOffsetMinutes(earlier, zone) === offsetBefore &&
      dayKey(earlier, zone) === key
    ) {
      return earlier
    }
  }
  return midnight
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
  return zonedWallTimeToDate(key, hour, 0, zone)
}

const MINUTE_FORMATTERS = createLruCache<string, Intl.DateTimeFormat>(16)

// The zone wall-clock minute-of-day of an instant (bucketing/positioning math;
// display formatting stays in format.ts). Read straight from `Intl` in the
// display zone — never through a device-local proxy Date, whose fields follow
// the DEVICE's DST rules and shift by an hour when the device sits in another
// zone across a transition (a New York phone showing Paris on March 8).
export function minuteOfDayInZone(date: Date, zone: string): number {
  return MINUTES_OF_DAY.getOrCreate(`${zone}|${date.getTime()}`, () =>
    readMinuteOfDay(date, zone),
  )
}

function readMinuteOfDay(date: Date, zone: string): number {
  const formatter = MINUTE_FORMATTERS.getOrCreate(
    zone,
    () =>
      new Intl.DateTimeFormat("en-US", {
        timeZone: zone,
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
      }),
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
  const ms = instant.getTime()
  if (Number.isNaN(ms)) throw new RangeError("Invalid time value")
  const utcDay = Math.floor(ms / DAY_MS)
  const dayOffset = DAY_OFFSETS.getOrCreate(`${zone}|${utcDay}`, () => {
    const startMs = utcDay * DAY_MS
    const startOffset = readZoneOffset(new Date(startMs), zone)
    const endOffset = readZoneOffset(new Date(startMs + DAY_MS - 1), zone)
    return startOffset === endOffset ? startOffset : null
  })
  if (dayOffset !== null) return dayOffset
  return ZONE_OFFSETS.getOrCreate(`${zone}|${ms}`, () =>
    readZoneOffset(instant, zone),
  )
}

function readZoneOffset(instant: Date, zone: string): number {
  const parts = offsetFormatter(zone).formatToParts(instant)
  for (let i = parts.length - 1; i >= 0; i -= 1) {
    const part = parts[i]!
    if (part.type !== "timeZoneName") continue
    const value = part.value
    if (value === "GMT" || value === "UTC") return 0
    const sign = value[3] === "-" || value[3] === "\u2212" ? -1 : 1
    return sign * (Number(value.slice(4, 6)) * 60 + Number(value.slice(7, 9)))
  }
  return 0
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
