import { WINDOWS_TO_IANA } from "./windows-zones"

type Transition = {
  /** Local wall-clock ms (interpreted as UTC epoch) where the new offset begins. */
  localStartMs: number
  /** Local wall-clock ms where the previous offset ended (for gap/overlap handling). */
  localEndMs: number
  offsetBeforeMs: number
  offsetAfterMs: number
}

type YearOffsetSchedule = {
  initialOffsetMs: number
  transitions: Transition[]
}

export type ResolvedTzid =
  | { kind: "utc" }
  | { kind: "iana"; zone: string }
  | { kind: "offset"; offsetMs: number }
  | { kind: "unknown" }

const formatterCache = new Map<string, Intl.DateTimeFormat>()
const resolvedTzidCache = new Map<string, ResolvedTzid>()
const unknownTzidCache = new Set<string>()
const yearScheduleCache = new Map<string, YearOffsetSchedule>()

const MAX_FORMATTER_CACHE = 512
const MAX_RESOLVED_TZID_CACHE = 1024
const MAX_UNKNOWN_TZID_CACHE = 256
const MAX_SCHEDULE_CACHE = 4096

const normalizeWindowsLabel = (label: string): string =>
  label.replace(/\s+/g, " ").trim().toLowerCase()

/**
 * Mirrors node-ical's `buildWindowsLabelIndex`: indexes full Windows labels,
 * labels without leading `(UTC...)`/`(GMT...)` prefixes, and comma-separated
 * city segments (e.g. `"Paris, Madrid"` -> `"Europe/Paris"`).
 */
const buildWindowsLabelIndex = (): Map<string, string> => {
  const index = new Map<string, string>()
  const addVariant = (label: string, iana: string) => {
    const normalized = normalizeWindowsLabel(label)
    if (!normalized || index.has(normalized)) return
    index.set(normalized, iana)
  }

  for (const [label, iana] of Object.entries(WINDOWS_TO_IANA)) {
    addVariant(label, iana)
    const withoutOffset = label
      .replace(/^\(utc[^)]*\)\s*/i, "")
      .replace(/^\(gmt[^)]*\)\s*/i, "")
    if (withoutOffset !== label) {
      addVariant(withoutOffset, iana)
      if (withoutOffset.includes(",")) {
        for (const segment of withoutOffset.split(",")) {
          addVariant(segment, iana)
        }
      }
    }
  }
  return index
}

const windowsLabelIndex = buildWindowsLabelIndex()

const mapWindowsZone = (label: string): string | null => {
  const exact = WINDOWS_TO_IANA[label]
  if (exact) return exact

  const normalized = normalizeWindowsLabel(label)
  const indexed = windowsLabelIndex.get(normalized)
  if (indexed) return indexed

  if (label.includes(",")) {
    for (const segment of label.split(",")) {
      const variant = windowsLabelIndex.get(normalizeWindowsLabel(segment))
      if (variant) return variant
    }
  }
  return null
}

/**
 * Parses textual UTC offsets (`"+05:30"`, `"GMT+1"`, `"UTC-4"`, `"(UTC+02:00)"`)
 * into signed milliseconds, matching `node-ical`'s `offsetLabelToMinutes`.
 */
const offsetLabelToMs = (offset: string): number | undefined => {
  if (!offset) return undefined
  const trimmed = offset
    .trim()
    .replace(/^\(?(?:utc|gmt)\)?\s*/i, "")
    .replace(/\)$/, "")
    .trim()
  const match = /^([+-])(\d{1,2})(?::?(\d{2}))?$/.exec(trimmed)
  if (!match) return undefined

  const sign = match[1] === "-" ? -1 : 1
  const hours = Number(match[2])
  const minutes = match[3] ? Number(match[3]) : 0
  if (minutes >= 60 || hours > 14 || (hours === 14 && minutes !== 0)) {
    return undefined
  }
  return sign * (hours * 60 + minutes) * 60_000
}

const getFormatter = (ianaZone: string): Intl.DateTimeFormat | null => {
  const existing = formatterCache.get(ianaZone)
  if (existing !== undefined) return existing
  try {
    const fmt = new Intl.DateTimeFormat("en-US", {
      timeZone: ianaZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    })
    if (formatterCache.size >= MAX_FORMATTER_CACHE) {
      const oldest = formatterCache.keys().next().value as string
      formatterCache.delete(oldest)
    }
    formatterCache.set(ianaZone, fmt)
    return fmt
  } catch {
    // Never cache failed lookups so hostile feeds with arbitrary TZIDs cannot
    // cause unbounded cache growth.
    return null
  }
}

/**
 * Computes UTC offset in milliseconds (local - utc) for an exact UTC instant.
 * Only invoked while building a year's DST transition schedule (~14-40 calls
 * ONCE per timezone per year).
 */
const utcOffsetAtMs = (fmt: Intl.DateTimeFormat, utcMs: number): number => {
  const parts = fmt.formatToParts(utcMs)
  let year = 0
  let month = 0
  let day = 0
  let hour = 0
  let minute = 0
  let second = 0
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i]
    switch (p.type) {
      case "year":
        year = Number(p.value)
        break
      case "month":
        month = Number(p.value)
        break
      case "day":
        day = Number(p.value)
        break
      case "hour":
        hour = Number(p.value) % 24
        break
      case "minute":
        minute = Number(p.value)
        break
      case "second":
        second = Number(p.value)
        break
    }
  }
  const asUtc = Date.UTC(year, month - 1, day, hour, minute, second)
  return Math.round((asUtc - utcMs) / 60_000) * 60_000
}

const getYearSchedule = (
  ianaZone: string,
  year: number,
  fmt: Intl.DateTimeFormat,
): YearOffsetSchedule => {
  const key = `${ianaZone}:${year}`
  const cached = yearScheduleCache.get(key)
  if (cached) return cached

  const startUtc = Date.UTC(year, 0, 1) - 86_400_000
  const endUtc = Date.UTC(year + 1, 0, 1) + 86_400_000
  const STEP_MS = 14 * 86_400_000

  let prevT = startUtc
  let prevOffset = utcOffsetAtMs(fmt, prevT)
  const initialOffsetMs = prevOffset
  const transitions: Transition[] = []

  const bisectTransition = (
    loStart: number,
    hiStart: number,
    before: number,
    after: number,
  ) => {
    let lo = loStart
    let hi = hiStart
    while (hi - lo > 60_000) {
      const mid = lo + Math.floor((hi - lo) / 120_000) * 60_000
      if (mid === lo) break
      if (utcOffsetAtMs(fmt, mid) === before) {
        lo = mid
      } else {
        hi = mid
      }
    }
    transitions.push({
      localEndMs: hi + before,
      localStartMs: hi + after,
      offsetBeforeMs: before,
      offsetAfterMs: after,
    })
  }

  for (let t = startUtc + STEP_MS; t <= endUtc; t += STEP_MS) {
    const sampleT = t > endUtc ? endUtc : t
    const offset = utcOffsetAtMs(fmt, sampleT)
    if (offset !== prevOffset) {
      bisectTransition(prevT, sampleT, prevOffset, offset)
      prevOffset = offset
    }
    prevT = sampleT
  }

  if (prevT < endUtc) {
    const offset = utcOffsetAtMs(fmt, endUtc)
    if (offset !== prevOffset) {
      bisectTransition(prevT, endUtc, prevOffset, offset)
    }
  }

  const schedule: YearOffsetSchedule = { initialOffsetMs, transitions }
  if (yearScheduleCache.size >= MAX_SCHEDULE_CACHE) {
    yearScheduleCache.clear()
  }
  yearScheduleCache.set(key, schedule)
  return schedule
}

/**
 * Resolves a raw iCalendar `TZID` parameter with exact parity to `node-ical`'s
 * `resolveTZID` so existing calendars never experience spurious event-time
 * shifts (which would emit false "class moved" notifications).
 */
export const resolveTzid = (rawTzid: string): ResolvedTzid => {
  const cached = resolvedTzidCache.get(rawTzid)
  if (cached !== undefined) return cached
  if (unknownTzidCache.has(rawTzid)) return { kind: "unknown" }

  let tz: string | null = rawTzid
  // Strip surrounding double-quotes only (do not trim whitespace or strip
  // non-IANA vendor prefixes, matching node-ical's exact behavior).
  if (
    tz.length >= 2 &&
    tz.charCodeAt(0) === 34 &&
    tz.charCodeAt(tz.length - 1) === 34
  ) {
    tz = tz.slice(1, -1)
  }

  let resolved: ResolvedTzid = { kind: "unknown" }

  if (tz === "UTC" || tz === "GMT" || tz === "Etc/UTC") {
    resolved = { kind: "utc" }
  } else {
    if (tz.includes(" ") || tz.includes(",")) {
      const mapped = mapWindowsZone(tz)
      if (mapped) tz = mapped
    }

    let offsetMs: number | undefined
    if (tz.startsWith("(")) {
      const offsetMatch = /([+-]\d{1,2}:\d{2})/.exec(tz)
      if (offsetMatch) {
        offsetMs = offsetLabelToMs(offsetMatch[1])
      }
      tz = null
    }

    if (offsetMs === undefined && tz) {
      const parsed = offsetLabelToMs(tz)
      if (parsed !== undefined) {
        offsetMs = parsed
        tz = null
      }
    }

    if (offsetMs !== undefined) {
      resolved = offsetMs === 0 ? { kind: "utc" } : { kind: "offset", offsetMs }
    } else if (tz && getFormatter(tz)) {
      resolved = { kind: "iana", zone: tz }
    }
  }

  if (resolved.kind === "unknown") {
    if (unknownTzidCache.size >= MAX_UNKNOWN_TZID_CACHE) {
      const oldest = unknownTzidCache.values().next().value as string
      unknownTzidCache.delete(oldest)
    }
    unknownTzidCache.add(rawTzid)
  } else {
    if (resolvedTzidCache.size >= MAX_RESOLVED_TZID_CACHE) {
      const oldest = resolvedTzidCache.keys().next().value as string
      resolvedTzidCache.delete(oldest)
    }
    resolvedTzidCache.set(rawTzid, resolved)
  }
  return resolved
}

/**
 * Converts a local wall-clock datetime `(year, month 1..12, day, hour, minute, second)`
 * in `tzid` to a UTC `Date` object.
 *
 * Fast path: ~30ns per call once the `(ianaZone, year)` transition table is cached.
 * Spring-forward gaps shift forward using `offsetBeforeMs` (matching RFC 5545
 * and `node-ical`); fall-back overlaps pick the later offset (`offsetAfterMs`).
 */
export const localWallTimeToUtcDate = (
  tzid: string,
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second: number,
): Date => {
  const localAsUtcMs = Date.UTC(year, month - 1, day, hour, minute, second)
  const resolved = resolveTzid(tzid)

  if (resolved.kind === "utc" || resolved.kind === "unknown") {
    return new Date(localAsUtcMs)
  }

  if (resolved.kind === "offset") {
    return new Date(localAsUtcMs - resolved.offsetMs)
  }

  const fmt = getFormatter(resolved.zone)
  if (!fmt) {
    return new Date(localAsUtcMs)
  }

  const schedule = getYearSchedule(resolved.zone, year, fmt)
  let offsetMs = schedule.initialOffsetMs
  const { transitions } = schedule
  for (let i = 0; i < transitions.length; i++) {
    const tr = transitions[i]
    if (localAsUtcMs >= tr.localStartMs) {
      offsetMs = tr.offsetAfterMs
    } else if (localAsUtcMs >= tr.localEndMs) {
      // Spring-forward gap (non-existent wall time): use pre-transition offset
      // so the instant advances forward into DST (e.g. Paris 02:30 -> 01:30Z).
      offsetMs = tr.offsetBeforeMs
      break
    } else {
      break
    }
  }
  return new Date(localAsUtcMs - offsetMs)
}
