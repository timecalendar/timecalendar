import { NoCalendarEventsError } from "modules/fetch/models/calendar-fetch-failure"
import {
  EventType,
  FetcherCalendarEvent,
} from "modules/fetch/models/event.model"
import { localWallTimeToUtcDate } from "./tz-converter"

const DAY_MS = 86_400_000

const parse2Digits = (s: string, i: number): number =>
  (s.charCodeAt(i) - 48) * 10 + (s.charCodeAt(i + 1) - 48)

const parse4Digits = (s: string, i: number): number =>
  (s.charCodeAt(i) - 48) * 1000 +
  (s.charCodeAt(i + 1) - 48) * 100 +
  (s.charCodeAt(i + 2) - 48) * 10 +
  (s.charCodeAt(i + 3) - 48)

const isDigit = (c: number): boolean => c >= 48 && c <= 57

/** Case-insensitive ASCII slice equality with zero allocations. */
const equalsAsciiUpper = (s: string, start: number, upper: string): boolean => {
  const n = upper.length
  for (let i = 0; i < n; i++) {
    let c = s.charCodeAt(start + i)
    if (c >= 97 && c <= 122) c -= 32
    if (c !== upper.charCodeAt(i)) return false
  }
  return true
}

/**
 * Text unescaping matching `node-ical`'s `text()` helper exactly:
 * sequential unescape of `\,`, `\;`, `\n`/`\N`, `\\`, then strip surrounding
 * double quotes on single-line values.
 * Zero allocations when the value contains neither backslash nor leading quote.
 */
const unescapeIcalText = (raw: string): string => {
  if (raw.length === 0) return raw
  let s = raw
  if (s.includes("\\")) {
    s = s
      .replace(/\\,/g, ",")
      .replace(/\\;/g, ";")
      .replace(/\\[nN]/g, "\n")
      .replace(/\\\\/g, "\\")
  }
  if (
    s.length >= 2 &&
    s.charCodeAt(0) === 34 /* " */ &&
    s.charCodeAt(s.length - 1) === 34 /* " */ &&
    !s.includes("\n") &&
    !s.includes("\r")
  ) {
    s = s.slice(1, -1)
  }
  return s
}

/**
 * Parses an RFC 5545 DURATION string (e.g. `PT1H30M`, `P1DT2H`, `P2W`, `-PT15M`)
 * into milliseconds. Returns 0 for malformed/empty strings.
 */
const parseDurationMs = (raw: string): number => {
  const len = raw.length
  if (len < 2) return 0

  let i = 0
  let sign = 1
  const first = raw.charCodeAt(0)
  if (first === 45 /* - */) {
    sign = -1
    i = 1
  } else if (first === 43 /* + */) {
    i = 1
  }

  if (
    i >= len ||
    (raw.charCodeAt(i) !== 80 /* P */ && raw.charCodeAt(i) !== 112) /* p */
  ) {
    return 0
  }
  i++

  let inTime = false
  let totalMs = 0
  let hasComponent = false

  while (i < len) {
    const c = raw.charCodeAt(i)
    if (c === 84 /* T */ || c === 116 /* t */) {
      inTime = true
      i++
      continue
    }
    if (!isDigit(c)) return 0
    let num = 0
    while (i < len && isDigit(raw.charCodeAt(i))) {
      num = num * 10 + (raw.charCodeAt(i) - 48)
      i++
    }
    if (i >= len) return 0
    const unit = raw.charCodeAt(i++)
    hasComponent = true
    if (unit === 87 /* W */ || unit === 119) {
      totalMs += num * 7 * DAY_MS
    } else if (unit === 68 /* D */ || unit === 100) {
      totalMs += num * DAY_MS
    } else if (inTime && (unit === 72 /* H */ || unit === 104)) {
      totalMs += num * 3_600_000
    } else if (inTime && (unit === 77 /* M */ || unit === 109)) {
      totalMs += num * 60_000
    } else if (inTime && (unit === 83 /* S */ || unit === 115)) {
      totalMs += num * 1_000
    } else {
      return 0
    }
  }

  return hasComponent ? sign * totalMs : 0
}

type ParsedDate = {
  date: Date
  allDay: boolean
}

const hasValueDateParam = (params: string): boolean => {
  if (params.length === 11 && equalsAsciiUpper(params, 0, ";VALUE=DATE")) {
    return true
  }
  if (params.length < 11) return false
  const upper = params.toUpperCase()
  return upper.includes("VALUE=DATE") && !upper.includes("VALUE=DATE-TIME")
}

const extractTzidParam = (params: string): string | null => {
  if (params.length > 6 && equalsAsciiUpper(params, 0, ";TZID=")) {
    let start = 6
    let end: number
    if (params.charCodeAt(start) === 34 /* " */) {
      start++
      end = params.indexOf('"', start)
      if (end === -1) end = params.length
    } else {
      end = params.indexOf(";", start)
      if (end === -1) end = params.length
    }
    return params.slice(start, end)
  }

  const upper = params.toUpperCase()
  let searchFrom = 0
  while (true) {
    const idx = upper.indexOf("TZID=", searchFrom)
    if (idx === -1) return null
    if (idx === 0 || params.charCodeAt(idx - 1) === 59 /* ; */) {
      let start = idx + 5
      let end: number
      if (start < params.length && params.charCodeAt(start) === 34 /* " */) {
        start++
        end = params.indexOf('"', start)
        if (end === -1) end = params.length
      } else {
        end = params.indexOf(";", start)
        if (end === -1) end = params.length
      }
      return params.slice(start, end)
    }
    searchFrom = idx + 5
  }
}

const parseIcalDate = (
  value: string,
  params: string,
  defaultTimeZone?: string,
): ParsedDate | null => {
  const v =
    value.charCodeAt(0) <= 32 || value.charCodeAt(value.length - 1) <= 32
      ? value.trim()
      : value
  const len = v.length
  if (len < 8) return null

  for (let i = 0; i < 8; i++) {
    if (!isDigit(v.charCodeAt(i))) return null
  }
  const year = parse4Digits(v, 0)
  const month = parse2Digits(v, 4)
  const day = parse2Digits(v, 6)

  if (len === 8 || (params.length > 0 && hasValueDateParam(params))) {
    return { date: new Date(Date.UTC(year, month - 1, day)), allDay: true }
  }

  if (
    len < 15 ||
    (v.charCodeAt(8) !== 84 /* T */ && v.charCodeAt(8) !== 116) /* t */
  ) {
    return null
  }

  const hour = parse2Digits(v, 9)
  const minute = parse2Digits(v, 11)
  const second = parse2Digits(v, 13)

  if (
    len >= 16 &&
    (v.charCodeAt(15) === 90 /* Z */ || v.charCodeAt(15) === 122) /* z */
  ) {
    return {
      date: new Date(Date.UTC(year, month - 1, day, hour, minute, second)),
      allDay: false,
    }
  }

  const tzid =
    (params.length > 0 ? extractTzidParam(params) : null) || defaultTimeZone
  return {
    date: tzid
      ? localWallTimeToUtcDate(tzid, year, month, day, hour, minute, second)
      : new Date(Date.UTC(year, month - 1, day, hour, minute, second)),
    allDay: false,
  }
}

const findValueColon = (line: string, start: number, end: number): number => {
  let inQuotes = false
  for (let i = start; i < end; i++) {
    const c = line.charCodeAt(i)
    if (c === 34 /* " */) {
      inQuotes = !inQuotes
    } else if (c === 58 /* : */ && !inQuotes) {
      return i
    }
  }
  return -1
}

const PROP_NONE = 0
const PROP_UID = 1
const PROP_SUMMARY = 2
const PROP_DESCRIPTION = 3
const PROP_LOCATION = 4
const PROP_DTSTART = 5
const PROP_DTEND = 6
const PROP_DURATION = 7
const PROP_SEQUENCE = 8
const PROP_RECURRENCE_ID = 9
const PROP_RRULE = 10

type StoredEntry = {
  event: FetcherCalendarEvent
  isOverride: boolean
  sequence: number
}

/**
 * Single-pass, zero-dependency RFC 5545 iCalendar parser.
 *
 * Scans directly over the input string using ASCII char-code matching without
 * splitting into a line array or running full-file regexes, skips unused
 * properties (`EXDATE`, `DTSTAMP`, `CREATED`, `VALARM`, `VTIMEZONE`)
 * in O(1) with zero allocations, and resolves IANA / Windows / offset TZIDs
 * via cached yearly DST tables with exact parity to `node-ical`.
 *
 * @param defaultTimeZone The zone of the times written without one, for the
 * schools that forget it. They are read as UTC when it is not given.
 */
export const parseIcal = (
  strIcal: string,
  defaultTimeZone?: string,
): FetcherCalendarEvent[] => {
  if (!strIcal) return []
  if (typeof strIcal !== "string") {
    throw new TypeError("Invalid iCalendar input")
  }

  const len = strIcal.length
  const entries: StoredEntry[] = []
  const uidToIndex = new Map<string, number>()

  let veventDepth = 0

  let uid = ""
  let summary = ""
  let description = ""
  let location = ""
  let hasSummary = false
  let hasDescription = false
  let hasLocation = false
  let start: Date | null = null
  let end: Date | null = null
  let allDay = false
  let durationMs: number | null = null
  let hasRecurrenceId = false
  let hasRrule = false
  let hasSequence = false
  let sequence = 0

  let pos = 0
  while (pos < len) {
    let lineEnd = strIcal.indexOf("\n", pos)
    if (lineEnd === -1) lineEnd = len
    const nextPos = lineEnd < len ? lineEnd + 1 : len
    const contentEnd =
      lineEnd > pos && strIcal.charCodeAt(lineEnd - 1) === 13 /* \r */
        ? lineEnd - 1
        : lineEnd

    if (contentEnd === pos) {
      pos = nextPos
      continue
    }

    let nameEnd = pos
    while (nameEnd < contentEnd) {
      const c = strIcal.charCodeAt(nameEnd)
      if (c === 58 /* : */ || c === 59 /* ; */) break
      nameEnd++
    }

    const nameLen = nameEnd - pos
    const firstChar = strIcal.charCodeAt(pos) & ~32

    if (
      nameLen === 5 &&
      firstChar === 66 /* B */ &&
      nameEnd < contentEnd &&
      strIcal.charCodeAt(nameEnd) === 58 &&
      equalsAsciiUpper(strIcal, pos, "BEGIN")
    ) {
      let compStart = nameEnd + 1
      let compEnd = contentEnd
      while (compStart < compEnd && strIcal.charCodeAt(compStart) <= 32) {
        compStart++
      }
      while (compEnd > compStart && strIcal.charCodeAt(compEnd - 1) <= 32) {
        compEnd--
      }
      const compLen = compEnd - compStart

      if (compLen === 6 && equalsAsciiUpper(strIcal, compStart, "VEVENT")) {
        veventDepth = 1
        uid = ""
        summary = ""
        description = ""
        location = ""
        hasSummary = false
        hasDescription = false
        hasLocation = false
        start = null
        end = null
        allDay = false
        durationMs = null
        hasRecurrenceId = false
        hasRrule = false
        hasSequence = false
        sequence = 0
      } else if (veventDepth > 0) {
        veventDepth++
      }
      pos = nextPos
      continue
    }

    if (
      nameLen === 3 &&
      firstChar === 69 /* E */ &&
      nameEnd < contentEnd &&
      strIcal.charCodeAt(nameEnd) === 58 &&
      equalsAsciiUpper(strIcal, pos, "END")
    ) {
      let compStart = nameEnd + 1
      let compEnd = contentEnd
      while (compStart < compEnd && strIcal.charCodeAt(compStart) <= 32) {
        compStart++
      }
      while (compEnd > compStart && strIcal.charCodeAt(compEnd - 1) <= 32) {
        compEnd--
      }
      const compLen = compEnd - compStart

      if (
        veventDepth === 1 &&
        compLen === 6 &&
        equalsAsciiUpper(strIcal, compStart, "VEVENT")
      ) {
        veventDepth = 0
        if (start) {
          let finalEnd = end
          if (!finalEnd) {
            if (durationMs !== null) {
              finalEnd = new Date(start.getTime() + durationMs)
            } else if (allDay) {
              finalEnd = new Date(start.getTime() + DAY_MS)
            } else {
              finalEnd = start
            }
          }

          const cleanUid = unescapeIcalText(uid)
          const cleanTitle = hasSummary ? unescapeIcalText(summary).trim() : ""
          const cleanDesc = hasDescription
            ? unescapeIcalText(description).trim()
            : ""
          const cleanLoc = hasLocation ? unescapeIcalText(location) : ""

          if (cleanUid.length === 0) {
            entries.push({
              event: {
                uid: cleanUid,
                title: cleanTitle,
                allDay,
                start,
                end: finalEnd,
                description: cleanDesc,
                location: cleanLoc,
                type: EventType.CLASS,
                teachers: [],
                tags: [],
                fields: {},
              },
              isOverride: hasRecurrenceId,
              sequence,
            })
          } else {
            const existingIdx = uidToIndex.get(cleanUid)
            if (existingIdx === undefined) {
              uidToIndex.set(cleanUid, entries.length)
              entries.push({
                event: {
                  uid: cleanUid,
                  title: cleanTitle,
                  allDay,
                  start,
                  end: finalEnd,
                  description: cleanDesc,
                  location: cleanLoc,
                  type: EventType.CLASS,
                  teachers: [],
                  tags: [],
                  fields: {},
                },
                isOverride: hasRecurrenceId,
                sequence,
              })
            } else if (!hasRecurrenceId) {
              // Matches node-ical duplicate-UID semantics:
              // - If existing is a RECURRENCE-ID override and current has RRULE,
              //   always accept the base series regardless of SEQUENCE.
              // - Otherwise accept when current SEQUENCE >= existing SEQUENCE.
              // - Merge present fields into existing event (preserving omitted fields).
              const existing = entries[existingIdx]
              if (
                (existing.isOverride && hasRrule) ||
                sequence >= existing.sequence
              ) {
                existing.event.start = start
                existing.event.end = finalEnd
                existing.event.allDay = allDay
                if (hasSummary) existing.event.title = cleanTitle
                if (hasDescription) existing.event.description = cleanDesc
                if (hasLocation) existing.event.location = cleanLoc
                if (hasSequence) existing.sequence = sequence
                if (hasRrule) existing.isOverride = false
              }
            }
          }
        }
      } else if (veventDepth > 1) {
        veventDepth--
      }
      pos = nextPos
      continue
    }

    let propTag = PROP_NONE
    if (veventDepth === 1) {
      if (
        nameLen === 3 &&
        firstChar === 85 &&
        equalsAsciiUpper(strIcal, pos, "UID")
      ) {
        propTag = PROP_UID
      } else if (nameLen === 7) {
        if (firstChar === 83 && equalsAsciiUpper(strIcal, pos, "SUMMARY")) {
          propTag = PROP_SUMMARY
        } else if (
          firstChar === 68 &&
          equalsAsciiUpper(strIcal, pos, "DTSTART")
        ) {
          propTag = PROP_DTSTART
        }
      } else if (nameLen === 5) {
        if (firstChar === 68 && equalsAsciiUpper(strIcal, pos, "DTEND")) {
          propTag = PROP_DTEND
        } else if (
          firstChar === 82 &&
          equalsAsciiUpper(strIcal, pos, "RRULE")
        ) {
          propTag = PROP_RRULE
        }
      } else if (nameLen === 8) {
        if (firstChar === 76 && equalsAsciiUpper(strIcal, pos, "LOCATION")) {
          propTag = PROP_LOCATION
        } else if (
          firstChar === 68 &&
          equalsAsciiUpper(strIcal, pos, "DURATION")
        ) {
          propTag = PROP_DURATION
        } else if (
          firstChar === 83 &&
          equalsAsciiUpper(strIcal, pos, "SEQUENCE")
        ) {
          propTag = PROP_SEQUENCE
        }
      } else if (
        nameLen === 11 &&
        firstChar === 68 &&
        equalsAsciiUpper(strIcal, pos, "DESCRIPTION")
      ) {
        propTag = PROP_DESCRIPTION
      } else if (
        nameLen === 13 &&
        firstChar === 82 &&
        equalsAsciiUpper(strIcal, pos, "RECURRENCE-ID")
      ) {
        propTag = PROP_RECURRENCE_ID
      }
    }

    if (propTag === PROP_RRULE) {
      hasRrule = true
      pos = nextPos
      while (pos < len) {
        const c = strIcal.charCodeAt(pos)
        if (c !== 32 /* space */ && c !== 9 /* tab */) break
        const contEnd = strIcal.indexOf("\n", pos)
        pos = contEnd === -1 ? len : contEnd + 1
      }
      continue
    }

    if (propTag === PROP_NONE) {
      pos = nextPos
      while (pos < len) {
        const c = strIcal.charCodeAt(pos)
        if (c !== 32 /* space */ && c !== 9 /* tab */) break
        const contEnd = strIcal.indexOf("\n", pos)
        pos = contEnd === -1 ? len : contEnd + 1
      }
      continue
    }

    let scanPos = nextPos
    let unfolded: string | null = null
    while (scanPos < len) {
      const c = strIcal.charCodeAt(scanPos)
      if (c !== 32 /* space */ && c !== 9 /* tab */) break
      let contEnd = strIcal.indexOf("\n", scanPos)
      if (contEnd === -1) contEnd = len
      const contNext = contEnd < len ? contEnd + 1 : len
      const contContentEnd =
        contEnd > scanPos && strIcal.charCodeAt(contEnd - 1) === 13
          ? contEnd - 1
          : contEnd
      if (unfolded === null) {
        unfolded = strIcal.slice(pos, contentEnd)
      }
      unfolded += strIcal.slice(scanPos + 1, contContentEnd)
      scanPos = contNext
    }

    pos = scanPos

    let params: string
    let value: string
    if (unfolded === null) {
      const colonIdx =
        strIcal.charCodeAt(nameEnd) === 58
          ? nameEnd
          : findValueColon(strIcal, nameEnd, contentEnd)
      if (colonIdx === -1) continue
      params = colonIdx > nameEnd ? strIcal.slice(nameEnd, colonIdx) : ""
      value = strIcal.slice(colonIdx + 1, contentEnd)
    } else {
      const colonIdx =
        unfolded.charCodeAt(nameLen) === 58
          ? nameLen
          : findValueColon(unfolded, nameLen, unfolded.length)
      if (colonIdx === -1) continue
      params = colonIdx > nameLen ? unfolded.slice(nameLen, colonIdx) : ""
      value = unfolded.slice(colonIdx + 1)
    }

    switch (propTag) {
      case PROP_UID:
        uid = value
        break
      case PROP_SUMMARY:
        summary = value
        hasSummary = true
        break
      case PROP_DESCRIPTION:
        description = value
        hasDescription = true
        break
      case PROP_LOCATION:
        location = value
        hasLocation = true
        break
      case PROP_DTSTART: {
        const parsed = parseIcalDate(value, params, defaultTimeZone)
        if (parsed) {
          start = parsed.date
          allDay = parsed.allDay
        }
        break
      }
      case PROP_DTEND: {
        const parsed = parseIcalDate(value, params, defaultTimeZone)
        if (parsed) {
          end = parsed.date
        }
        break
      }
      case PROP_DURATION:
        durationMs = parseDurationMs(value)
        break
      case PROP_RECURRENCE_ID:
        hasRecurrenceId = true
        break
      case PROP_SEQUENCE: {
        const parsedSeq = Number.parseInt(value, 10)
        if (!Number.isNaN(parsedSeq)) {
          sequence = parsedSeq
          hasSequence = true
        }
        break
      }
    }
  }

  if (entries.length === 0) {
    throw new NoCalendarEventsError()
  }

  const events = new Array<FetcherCalendarEvent>(entries.length)
  for (let i = 0; i < entries.length; i++) {
    events[i] = entries[i].event
  }
  return events
}
