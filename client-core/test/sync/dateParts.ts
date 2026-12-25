import { utf8Bytes } from "../../src/classes/sha256"
import { readRepeat } from "../../src/events"
import { isDay } from "../../src/events/days"
import { ACCOUNT_LIMITS } from "../../src/limits"
import type { Json } from "../../src/sync/contract"

// The two values of a series, as an account checks them. A part that nobody knows is a
// newer rule or a newer name: refused, and never dropped, or it would say another thing.

/** An account computes no date, so it takes every zone that is written like one. */
export const isRepeat = (value: Json): boolean =>
  readRepeat(value, () => ({})) !== null

/** An id is kept as it comes or refused, as `isUsableId` of the server. */
const isUsableId = (id: string) =>
  id !== "" &&
  utf8Bytes(id).length <= ACCOUNT_LIMITS.recordIdBytes &&
  // Postgres refuses the first, and half an emoji is no text.
  !/[\0\ud800-\udfff]/u.test(id)

/** The same examples go through this and the server: `repeat-checks.test.ts` there. */
export function isDateOf(value: Json): boolean {
  if (typeof value !== "object" || value === null) return false
  const { event, day, ...rest } = value as { readonly [name: string]: Json }
  return (
    typeof event === "string" &&
    isUsableId(event) &&
    isDay(day) &&
    Object.keys(rest).length === 0
  )
}
