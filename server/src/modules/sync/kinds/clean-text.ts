import { SYNC_LIMITS } from "modules/sync/kinds/sync-limits"

const HALF_EMOJI = /[\ud800-\udfff]/gu

/** Postgres refuses it in any text, even inside JSON. */
const withoutNul = (text: string) => text.split("\0").join("")

/** What a student or a school wrote, as it is stored. */
export const cleanText = (text: string): string =>
  withoutNul(text).replace(HALF_EMOJI, "").normalize("NFC")

/**
 * A text of a class copy. It says which class it is, so its accents keep their
 * form, and half an emoji becomes U+FFFD, as in `client-core/src/classes`.
 */
export const cleanClassText = (text: string): string =>
  withoutNul(text).replace(HALF_EMOJI, "\ufffd")

/** The id of a class, as `readClassId` of client-core. "" when it has none. */
export const cleanClassId = (value: unknown): string => {
  if (typeof value !== "string") return ""
  const id = cleanClassText(value).trim()
  return Buffer.byteLength(id) <= SYNC_LIMITS.recordIdBytes ? id : ""
}

/** The length a limit counts: an emoji is one character or a few, never bytes. */
export const lengthOf = (text: string): number => Array.from(text).length

/**
 * An id made by a device. It is kept as it comes or refused, never cleaned: the
 * device would not find its item again.
 */
export const isUsableId = (value: unknown): value is string =>
  typeof value === "string" &&
  value !== "" &&
  Buffer.byteLength(value) <= SYNC_LIMITS.recordIdBytes &&
  !value.includes("\0") &&
  value.search(HALF_EMOJI) === -1

const INSTANT = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z$/u

/** Milliseconds since 1970, null for what is not an ISO instant in UTC. */
export const readInstant = (value: unknown): number | null => {
  if (typeof value !== "string" || !INSTANT.test(value)) return null
  const time = Date.parse(value)
  // 30 February: JavaScript reads it as a day of March.
  return !Number.isNaN(time) &&
    new Date(time).toISOString().slice(0, 10) === value.slice(0, 10)
    ? time
    : null
}
