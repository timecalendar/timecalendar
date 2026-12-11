// Minimal RFC 5545 (iCalendar) writer for the public timetable's downloads.
//
// - Lines end with CRLF and are folded at 75 octets (UTF-8 bytes, never
//   splitting a multi-byte character); continuation lines start with a space.
// - TEXT values escape backslash, semicolon, comma and newlines (§3.3.11).
// - Timed events are written in UTC (`YYYYMMDDTHHMMSSZ`, §3.3.5 form #2) so no
//   VTIMEZONE is needed; all-day events use `VALUE=DATE` with an exclusive
//   DTEND (§3.6.1).

import { addDays, startOfDay } from "./dates.ts"
import type { EventKind, TimetableEvent } from "./types.ts"

const CRLF = "\r\n"
const MAX_LINE_OCTETS = 75
const PRODID = "-//TimeCalendar//Emploi du temps partagé//FR"

/** ASCII controls other than TAB/LF/CR, which iCalendar TEXT may not carry. */
function isForbiddenControl(char: string): boolean {
  const code = char.charCodeAt(0)
  return (
    (code < 0x20 && code !== 0x09 && code !== 0x0a && code !== 0x0d) ||
    code === 0x7f
  )
}

export function escapeIcsText(value: string): string {
  return Array.from(value)
    .filter((char) => !isForbiddenControl(char))
    .join("")
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r\n|\r|\n/g, "\\n")
}

const pad = (value: number, length = 2) => String(value).padStart(length, "0")

/** `YYYYMMDDTHHMMSSZ` in UTC. */
export function formatIcsUtc(date: Date): string {
  return (
    `${pad(date.getUTCFullYear(), 4)}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}` +
    `T${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}Z`
  )
}

/** `YYYYMMDD` of the local calendar day. */
export function formatIcsDate(date: Date): string {
  return `${pad(date.getFullYear(), 4)}${pad(date.getMonth() + 1)}${pad(date.getDate())}`
}

const encoder = new TextEncoder()

/** Folds a content line so that no physical line exceeds 75 octets. */
export function foldIcsLine(line: string): string {
  if (encoder.encode(line).length <= MAX_LINE_OCTETS) return line
  const parts: string[] = []
  let current = ""
  let currentOctets = 0
  // The first line holds 75 octets; continuations hold 74 after the space.
  let limit = MAX_LINE_OCTETS
  for (const char of line) {
    const octets = encoder.encode(char).length
    if (currentOctets + octets > limit) {
      parts.push(current)
      current = ""
      currentOctets = 0
      limit = MAX_LINE_OCTETS - 1
    }
    current += char
    currentOctets += octets
  }
  parts.push(current)
  return parts.join(`${CRLF} `)
}

const KIND_CATEGORY: Record<EventKind, string> = {
  cm: "CM",
  td: "TD",
  tp: "TP",
  tp2: "TP",
  project: "Projet",
  exam: "Examen",
  class: "Cours",
}

function eventDescription(event: TimetableEvent): string | null {
  const parts: string[] = []
  if (event.teachers.length > 0) {
    parts.push(
      `${event.teachers.length > 1 ? "Enseignants" : "Enseignant"} : ${event.teachers.join(", ")}`,
    )
  }
  if (event.description?.trim()) parts.push(event.description.trim())
  return parts.length > 0 ? parts.join("\n\n") : null
}

function eventLines(event: TimetableEvent, stamp: Date): string[] {
  const lines = [
    "BEGIN:VEVENT",
    `UID:${escapeIcsText(event.uid)}@timecalendar.app`,
    `DTSTAMP:${formatIcsUtc(stamp)}`,
  ]
  if (event.allDay) {
    const firstDay = startOfDay(event.start)
    const lastDay = startOfDay(
      new Date(Math.max(event.end.getTime() - 1, event.start.getTime())),
    )
    lines.push(
      `DTSTART;VALUE=DATE:${formatIcsDate(firstDay)}`,
      `DTEND;VALUE=DATE:${formatIcsDate(addDays(lastDay, 1))}`,
    )
  } else {
    const end = event.end > event.start ? event.end : event.start
    lines.push(
      `DTSTART:${formatIcsUtc(event.start)}`,
      `DTEND:${formatIcsUtc(end)}`,
    )
  }
  lines.push(`SUMMARY:${escapeIcsText(event.title)}`)
  if (event.location?.trim()) {
    lines.push(`LOCATION:${escapeIcsText(event.location.trim())}`)
  }
  const description = eventDescription(event)
  if (description) lines.push(`DESCRIPTION:${escapeIcsText(description)}`)
  lines.push(`CATEGORIES:${escapeIcsText(KIND_CATEGORY[event.kind])}`)
  lines.push("TRANSP:OPAQUE", "END:VEVENT")
  return lines
}

export type IcsOptions = {
  calendarName: string
  /** DTSTAMP of every VEVENT — the moment the file is generated. */
  generatedAt: Date
}

/** A complete VCALENDAR document for `events`, CRLF-terminated. */
export function buildIcsCalendar(
  events: readonly TimetableEvent[],
  { calendarName, generatedAt }: IcsOptions,
): string {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    `PRODID:${PRODID}`,
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${escapeIcsText(calendarName)}`,
    ...events.flatMap((event) => eventLines(event, generatedAt)),
    "END:VCALENDAR",
  ]
  return lines.map(foldIcsLine).join(CRLF) + CRLF
}

/** A filesystem-friendly `.ics` file name derived from `name`. */
export function icsFileName(name: string): string {
  const slug = name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
  return `${slug || "emploi-du-temps"}.ics`
}
