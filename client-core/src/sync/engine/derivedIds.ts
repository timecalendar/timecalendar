import { sha256Hex } from "../../classes/sha256"
import type { Day } from "../../events"
import type { RecordRef } from "../contract"

/** What an id is made from. */
type Origin =
  /** A deleted item that is brought back: its kind and its old id. */
  | readonly [use: "restored", kind: string, record: string]
  /** An edit sent again for the calendar that stays: its old id and that one. */
  | readonly [use: "moved", change: string, into: string]
  /** A text offered back before a newer one of the same item. */
  | readonly [use: "earlier", kind: string, record: string, text: string]
  /** The mark of a date, from its name: the first series and the day. */
  | readonly [use: "dateMark", event: string, day: Day]
  /** The event that replaces a date, from the same name. */
  | readonly [use: "changedDate", event: string, day: Day]

const PREFIX = "timecalendar-sync"

/**
 * A UUID that every device computes alike from the ids it already knows, so that
 * two devices doing the same thing write one item, or send one change.
 *
 * Never change what it gives: two versions of the app are in use at a time. It
 * is the start of the SHA-256 of the prefix and of the parts, one on each line,
 * marked as a UUID of version 8.
 */
export function getDerivedId(...origin: Origin): string {
  const digits = sha256Hex([PREFIX, ...origin].join("\n"))
  const variant = "89ab"[Number.parseInt(digits.charAt(16), 16) % 4]
  return [
    digits.slice(0, 8),
    digits.slice(8, 12),
    `8${digits.slice(13, 16)}`,
    `${variant}${digits.slice(17, 20)}`,
    digits.slice(20, 32),
  ].join("-")
}

/** The id under which a deleted item is created again. */
export const getRestoredId = ({ kind, record }: RecordRef): string =>
  getDerivedId("restored", kind, record)

/** Whether `id` has the UUIDv8 shape produced by `getDerivedId`. */
export const isDerivedIdFormat = (id: string): boolean =>
  id.length === 36 &&
  id.charCodeAt(14) === 56 &&
  id.charCodeAt(8) === 45 &&
  id.charCodeAt(13) === 45 &&
  id.charCodeAt(18) === 45 &&
  id.charCodeAt(23) === 45
