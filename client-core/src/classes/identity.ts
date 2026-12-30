import { normalizeSubjectKey, type SubjectKey } from "../subjects"
import { sha256Hex, utf8Bytes } from "./sha256"

/** Longest id of a class, in UTF-8 bytes once trimmed. */
export const CLASS_ID_MAX_BYTES = 512

declare const classMarkKey: unique symbol

/** The key of a record of marks: a fingerprint, 64 hexadecimal digits. */
export type ClassMarkKey = string & { readonly [classMarkKey]: true }

/** What identifies a class: its id, title and start, as the school gives them. */
export type ClassIdentity = {
  uid: string
  /** The school's own title, whole: never the student's name for the subject. */
  title: string
  /** An ISO instant that carries its offset: "2026-12-15T08:00:00.000Z". */
  start: string
}

const HALF_OR_WHOLE_EMOJI = /[\ud800-\udfff]/

const repairCharacter = (character: string): string =>
  character.length === 1 && HALF_OR_WHOLE_EMOJI.test(character)
    ? "\ufffd"
    : character

/**
 * Half an emoji becomes U+FFFD, as it does in any UTF-8 text. Ids, titles and
 * places are read this way before they are compared, stored or hashed: otherwise
 * two different classes could share one key.
 *
 * No `u` flag here: Babel can rewrite such a pattern into one that also takes
 * the character before the half, which gives another key.
 */
export const repairText = (text: string): string =>
  HALF_OR_WHOLE_EMOJI.test(text)
    ? Array.from(text, repairCharacter).join("")
    : text

/** The key of a title or of a place, "" for none. */
export const readTextKey = (value: unknown): SubjectKey =>
  normalizeSubjectKey(typeof value === "string" ? repairText(value) : undefined)

/** A trimmed id, or "" for a missing, blank or oversized one. */
export function readClassId(value: unknown): string {
  if (typeof value !== "string") return ""
  const uid = repairText(value).trim()
  // A UTF-16 unit takes 3 bytes at most.
  if (uid.length * 3 <= CLASS_ID_MAX_BYTES) return uid
  return utf8Bytes(uid).length <= CLASS_ID_MAX_BYTES ? uid : ""
}

/** The instants written with a year of four digits that has no leading zero. */
const FIRST_SECOND = Date.UTC(1000, 0, 1) / 1000
const LAST_SECOND = Date.UTC(9999, 11, 31, 23, 59, 59) / 1000

const isDigit = (code: number): boolean => code >= 48 && code <= 57

function read2(text: string, at: number): number {
  const a = text.charCodeAt(at)
  const b = text.charCodeAt(at + 1)
  return isDigit(a) && isDigit(b) ? (a - 48) * 10 + (b - 48) : -1
}

function read4(text: string, at: number): number {
  const a = text.charCodeAt(at)
  const b = text.charCodeAt(at + 1)
  const c = text.charCodeAt(at + 2)
  const d = text.charCodeAt(at + 3)
  return isDigit(a) && isDigit(b) && isDigit(c) && isDigit(d)
    ? (a - 48) * 1000 + (b - 48) * 100 + (c - 48) * 10 + (d - 48)
    : -1
}

function daysInMonth(year: number, month: number): number {
  if (month === 2)
    return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0 ? 29 : 28
  if (month === 4 || month === 6 || month === 9 || month === 11) return 30
  return 31
}

/** Days since 1970-01-01 for a real Gregorian calendar date with year >= 100. */
function civilToDays(year: number, month: number, day: number): number {
  const y = month <= 2 ? year - 1 : year
  const era = (y / 400) | 0
  const yoe = y - era * 400
  const doy = (((153 * (month + (month > 2 ? -3 : 9)) + 2) / 5) | 0) + day - 1
  const doe = yoe * 365 + (yoe >> 2) - ((yoe / 100) | 0) + doy
  return era * 146097 + doe - 719468
}

/**
 * An ISO instant in whole seconds, null when it is not one. `Date.parse` would
 * read a text without offset in the time zone of the device, and accept other
 * forms on one engine only: two devices would give two answers.
 *
 * Null too outside the years 1000 to 9999 in UTC: `writeInstant` would write
 * such a year in a form that this function does not read back.
 */
export function readInstant(value: unknown): number | null {
  if (typeof value !== "string") return null
  const len = value.length
  // Shortest valid form is "YYYY-MM-DDTHH:mmZ" (17 chars).
  if (
    len < 17 ||
    value.charCodeAt(4) !== 45 ||
    value.charCodeAt(7) !== 45 ||
    value.charCodeAt(10) !== 84 ||
    value.charCodeAt(13) !== 58
  )
    return null

  const year = read4(value, 0)
  const month = read2(value, 5)
  const day = read2(value, 8)
  const hours = read2(value, 11)
  const minutes = read2(value, 14)
  if (
    // Date.UTC reads the years below 100 as 19xx, and 30 February as 2 March.
    year < 100 ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    (day > 28 && day > daysInMonth(year, month)) ||
    hours < 0 ||
    hours > 23 ||
    minutes < 0 ||
    minutes > 59
  )
    return null

  let pos = 16
  let seconds = 0
  if (pos < len && value.charCodeAt(pos) === 58) {
    if (pos + 3 > len) return null
    seconds = read2(value, pos + 1)
    if (seconds < 0 || seconds > 59) return null
    pos += 3
    if (pos < len && value.charCodeAt(pos) === 46) {
      pos += 1
      const fracStart = pos
      while (pos < len && isDigit(value.charCodeAt(pos))) pos += 1
      if (pos === fracStart) return null
    }
  }

  if (pos >= len) return null
  let offset = 0
  const tz = value.charCodeAt(pos)
  if (tz === 90) {
    if (pos + 1 !== len) return null
  } else if (tz === 43 || tz === 45) {
    pos += 1
    if (pos + 4 > len) return null
    const offsetH = read2(value, pos)
    pos += 2
    if (pos < len && value.charCodeAt(pos) === 58) pos += 1
    if (pos + 2 !== len) return null
    const offsetMi = read2(value, pos)
    if (offsetH < 0 || offsetH > 23 || offsetMi < 0 || offsetMi > 59)
      return null
    offset = offsetH * 3600 + offsetMi * 60
    if (tz === 45) offset = -offset
  } else {
    return null
  }

  const instant =
    civilToDays(year, month, day) * 86_400 +
    hours * 3600 +
    minutes * 60 +
    seconds -
    offset
  return instant >= FIRST_SECOND && instant <= LAST_SECOND ? instant : null
}

/** Whole seconds as they are stored: "2026-12-15T08:00:00Z". */
export function writeInstant(seconds: number): string {
  return new Date(seconds * 1000).toISOString().replace(".000Z", "Z")
}

/** Whether this class has a usable id and start, without hashing its key. */
export function hasClassMarkKey(event: ClassIdentity): boolean {
  return readClassId(event.uid) !== "" && readInstant(event.start) !== null
}

/**
 * The key of a new record of marks on this class, null when its id or its start
 * cannot be used. Frozen by examples/classes.json: another key for the same
 * class would rename records in every account.
 *
 * Neither a title key nor a start can hold a line break, so two classes never
 * give the same text, and the first line keeps the two kinds of keys apart.
 */
export function getClassMarkKey(event: ClassIdentity): ClassMarkKey | null {
  const uid = readClassId(event.uid)
  const start = readInstant(event.start)
  if (!uid || start === null) return null
  const parts = ["class", uid, readTextKey(event.title), writeInstant(start)]
  return sha256Hex(parts.join("\n")) as ClassMarkKey
}

/**
 * The key of a mark saved before copies existed, whose class is no longer known.
 * Frozen like the other one.
 */
export function getIdOnlyMarkKey(uid: string): ClassMarkKey | null {
  const id = readClassId(uid)
  return id ? (sha256Hex(`id\n${id}`) as ClassMarkKey) : null
}
