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

const INSTANT =
  /^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d)(?::(\d\d)(?:\.\d+)?)?(?:Z|([+-])(\d\d):?(\d\d))$/u

/** The instants written with a year of four digits that has no leading zero. */
const FIRST_SECOND = Date.UTC(1000, 0, 1) / 1000
const LAST_SECOND = Date.UTC(9999, 11, 31, 23, 59, 59) / 1000

/**
 * An ISO instant in whole seconds, null when it is not one. `Date.parse` would
 * read a text without offset in the time zone of the device, and accept other
 * forms on one engine only: two devices would give two answers.
 *
 * Null too outside the years 1000 to 9999 in UTC: `writeInstant` would write
 * such a year in a form that this function does not read back.
 */
export function readInstant(value: unknown): number | null {
  const parts = typeof value === "string" ? INSTANT.exec(value) : null
  if (!parts) return null
  const [, y, mo, d, h, mi, s = "0", sign, offsetH = "0", offsetMi = "0"] =
    parts
  const [year, month, day] = [Number(y), Number(mo), Number(d)]
  const [hours, minutes, seconds] = [Number(h), Number(mi), Number(s)]
  const isReal =
    // Date.UTC reads the years below 100 as 19xx, and 30 February as 2 March.
    year >= 100 &&
    month >= 1 &&
    month <= 12 &&
    day >= 1 &&
    (day <= 28 || day <= new Date(Date.UTC(year, month, 0)).getUTCDate()) &&
    hours <= 23 &&
    minutes <= 59 &&
    seconds <= 59 &&
    Number(offsetH) <= 23 &&
    Number(offsetMi) <= 59
  if (!isReal) return null
  const offset = Number(offsetH) * 3600 + Number(offsetMi) * 60
  const instant =
    Date.UTC(year, month - 1, day, hours, minutes, seconds) / 1000 -
    (sign === "-" ? -offset : offset)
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
