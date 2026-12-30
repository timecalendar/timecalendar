import { DAY_MS } from "./days"

// The only place that turns the clock of a zone into an instant, and back. The time a
// clock shows is a number: the milliseconds of that day and hour, read as if in UTC.

const MINUTE_MS = 60 * 1000

/**
 * What the clock of a zone adds to UTC at an instant, in minutes: 60 in Paris in
 * winter. Null for a zone that this device does not know.
 */
export type ZoneClock = (zone: string) => ((instant: Date) => number) | null

const formatters = new Map<string, Intl.DateTimeFormat | null>()
const MAX_FORMATTERS = 512

/** Kept, because making one is slow. */
function formatterOf(zone: string): Intl.DateTimeFormat | null {
  let formatter = formatters.get(zone)
  if (formatter === undefined) {
    try {
      formatter = new Intl.DateTimeFormat("en-US", {
        timeZone: zone,
        hourCycle: "h23",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
      })
    } catch {
      formatter = null
    }
    if (formatters.size >= MAX_FORMATTERS) {
      const oldest = formatters.keys().next()
      if (!oldest.done) formatters.delete(oldest.value)
    }
    formatters.set(zone, formatter)
  }
  return formatter
}

/** The clock of the device. */
export const intlClock: ZoneClock = (zone) => {
  const formatter = formatterOf(zone)
  if (!formatter) return null
  return (instant) => {
    const parts = formatter.formatToParts(instant)
    let year = Number.NaN
    let month = Number.NaN
    let day = Number.NaN
    let hour = Number.NaN
    let minute = Number.NaN
    for (let i = 0; i < parts.length; i += 1) {
      const part = parts[i]!
      switch (part.type) {
        case "year":
          year = Number(part.value)
          break
        case "month":
          month = Number(part.value)
          break
        case "day":
          day = Number(part.value)
          break
        case "hour":
          hour = Number(part.value)
          break
        case "minute":
          minute = Number(part.value)
          break
      }
    }
    const shown = Date.UTC(
      year,
      month - 1,
      day,
      // Some engines write midnight as 24.
      hour % 24,
      minute,
    )
    return shown / MINUTE_MS - Math.floor(instant.getTime() / MINUTE_MS)
  }
}

export type WallClock = {
  /** What the clock shows at an instant. */
  shownAt: (instant: number) => number
  /**
   * The instant when the clock shows this. An hour that it skips is moved forward by
   * the length of the jump, and one that it shows twice is the first one.
   */
  instantOf: (shown: number) => number
}

const MAX_SHARED_ZONES = 64
const MAX_MIDNIGHTS_PER_ZONE = 4096
const sharedIntlClocks = new Map<string, WallClock | null>()

function makeWallClock(
  read: (instant: Date) => number,
  maxMidnights: number,
): WallClock {
  const midnights = new Map<number, number>()
  const atMidnight = (day: number) => {
    let offset = midnights.get(day)
    if (offset === undefined) {
      offset = read(new Date(day * DAY_MS)) * MINUTE_MS
      if (midnights.size >= maxMidnights) {
        const oldest = midnights.keys().next()
        if (!oldest.done) midnights.delete(oldest.value)
      }
      midnights.set(day, offset)
    }
    return offset
  }
  const offsetAt = (instant: number) => {
    const day = Math.floor(instant / DAY_MS)
    const offset = atMidnight(day)
    return offset === atMidnight(day + 1)
      ? offset
      : read(new Date(instant)) * MINUTE_MS
  }
  return {
    shownAt: (instant) => instant + offsetAt(instant),
    instantOf(shown) {
      const before = offsetAt(shown - DAY_MS)
      const after = offsetAt(shown + DAY_MS)
      const first = shown - before
      if (before === after || offsetAt(first) === before) return first
      const second = shown - after
      // Neither one shows it: the clock skips it, and the offset from before the
      // jump gives the hour that follows by as much.
      return offsetAt(second) === after ? second : first
    },
  }
}

/**
 * The clock of one zone for one calculation. Asking for an offset is the slow part on a
 * phone, so it is asked once a day and not once a date: when a day starts and ends with
 * the same offset, it has no other. No zone changes twice within four days since 1970.
 */
export function openWallClock(
  zone: string,
  clock: ZoneClock,
): WallClock | null {
  if (clock === intlClock) {
    let wall = sharedIntlClocks.get(zone)
    if (wall === undefined) {
      const read = clock(zone)
      wall = read ? makeWallClock(read, MAX_MIDNIGHTS_PER_ZONE) : null
      if (sharedIntlClocks.size >= MAX_SHARED_ZONES) {
        const oldest = sharedIntlClocks.keys().next()
        if (!oldest.done) sharedIntlClocks.delete(oldest.value)
      }
      sharedIntlClocks.set(zone, wall)
    }
    return wall
  }
  const read = clock(zone)
  if (!read) return null
  return makeWallClock(read, MAX_MIDNIGHTS_PER_ZONE)
}
