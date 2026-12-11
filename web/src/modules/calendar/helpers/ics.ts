import { format } from "date-fns"
import type { CalendarEventData } from "../types"
import { eventInterval } from "./dateHelpers"
import { EVENT_TYPE_LABELS } from "./eventStyle"

// An RFC 5545 iCalendar writer for the courses the workspace shows: one
// VCALENDAR of VEVENTs that any calendar app imports. Timed courses are written
// as UTC instants, all-day ones as floating dates with an exclusive end. Text
// values are escaped, lines are folded at 75 octets without ever splitting a
// UTF-8 sequence, and every line ends with CRLF.

const CRLF = "\r\n"
const MAX_LINE_OCTETS = 75
const PRODID = "-//TimeCalendar//Web//FR"
const UID_DOMAIN = "timecalendar.app"

export type IcsEvent = Pick<
  CalendarEventData,
  | "uid"
  | "title"
  | "start"
  | "end"
  | "allDay"
  | "type"
  | "location"
  | "description"
  | "teachers"
  | "tags"
  | "canceled"
>

export type IcsOptions = {
  /** `X-WR-CALNAME`: the name calendar apps give the imported calendar. */
  name?: string
  /** `DTSTAMP` of every event; defaults to now. */
  now?: Date
}

// Control characters other than the line breaks escaping turns into `\n`.
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g

/** A TEXT value (RFC 5545 §3.3.11): `\\`, `\;`, `\,` and `\n` escaped. */
export function escapeIcsText(value: string): string {
  return value
    .replace(CONTROL_CHARS, "")
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r\n|\r|\n/g, "\\n")
}

const utf8Length = (codePoint: number) =>
  codePoint < 0x80 ? 1 : codePoint < 0x800 ? 2 : codePoint < 0x10000 ? 3 : 4

/**
 * Folds one content line (RFC 5545 §3.1): no physical line exceeds 75 octets,
 * continuation lines start with a space, and a split never falls inside a
 * UTF-8 sequence (the string is walked by code point).
 */
export function foldIcsLine(line: string): string {
  const parts: string[] = []
  let current = ""
  let octets = 0
  for (const char of line) {
    const size = utf8Length(char.codePointAt(0) ?? 0)
    if (octets + size > MAX_LINE_OCTETS) {
      parts.push(current)
      // The leading space of a continuation line counts toward its 75 octets.
      current = " "
      octets = 1
    }
    current += char
    octets += size
  }
  parts.push(current)
  return parts.join(CRLF)
}

const pad = (value: number) => String(value).padStart(2, "0")

/** `YYYYMMDDTHHMMSSZ`. */
export function formatIcsUtc(date: Date): string {
  return (
    `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}` +
    `T${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}Z`
  )
}

/** `YYYYMMDD` of a local date. */
const formatIcsDate = (date: Date) => format(date, "yyyyMMdd")

/**
 * A UID that stays the same across exports, so importing a file twice updates
 * the courses instead of duplicating them. Source UIDs repeat across the
 * occurrences of a course, so the start instant is part of it.
 */
function eventUid(event: IcsEvent): string {
  const base = event.uid.replace(/[^A-Za-z0-9._@-]/g, "").slice(0, 120) || "ev"
  const start = formatIcsUtc(new Date(event.start))
  return `${base}-${start}@${UID_DOMAIN}`
}

function eventDescription(event: IcsEvent): string | null {
  const parts = [
    event.description?.trim(),
    event.teachers.length > 0
      ? `${event.teachers.length > 1 ? "Enseignants" : "Enseignant"} : ${event.teachers.join(", ")}`
      : null,
  ].filter((part): part is string => Boolean(part))
  return parts.length > 0 ? parts.join("\n\n") : null
}

function eventLines(event: IcsEvent, stamp: string): string[] {
  const lines = ["BEGIN:VEVENT", `UID:${eventUid(event)}`, `DTSTAMP:${stamp}`]
  if (event.allDay) {
    const { start, end } = eventInterval(event)
    lines.push(
      `DTSTART;VALUE=DATE:${formatIcsDate(start)}`,
      `DTEND;VALUE=DATE:${formatIcsDate(end)}`,
    )
  } else {
    lines.push(
      `DTSTART:${formatIcsUtc(new Date(event.start))}`,
      `DTEND:${formatIcsUtc(new Date(event.end))}`,
    )
  }
  lines.push(`SUMMARY:${escapeIcsText(event.title)}`)
  if (event.location) lines.push(`LOCATION:${escapeIcsText(event.location)}`)
  const description = eventDescription(event)
  if (description) lines.push(`DESCRIPTION:${escapeIcsText(description)}`)
  const categories = [
    EVENT_TYPE_LABELS[event.type],
    ...event.tags.map((tag) => tag.name),
  ]
    .filter((category) => category.trim())
    .map(escapeIcsText)
  if (categories.length > 0) lines.push(`CATEGORIES:${categories.join(",")}`)
  if (event.canceled) lines.push("STATUS:CANCELLED")
  lines.push("END:VEVENT")
  return lines
}

/** A complete `.ics` document for `events`, CRLF line endings throughout. */
export function buildIcsCalendar(
  events: readonly IcsEvent[],
  { name, now = new Date() }: IcsOptions = {},
): string {
  const stamp = formatIcsUtc(now)
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    `PRODID:${PRODID}`,
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    ...(name?.trim() ? [`X-WR-CALNAME:${escapeIcsText(name.trim())}`] : []),
    ...events.flatMap((event) => eventLines(event, stamp)),
    "END:VCALENDAR",
  ]
  return lines.map(foldIcsLine).join(CRLF) + CRLF
}
