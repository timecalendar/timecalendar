import { readRepeat } from "../../src/events"
import { isDay } from "../../src/events/days"
import type { Json } from "../../src/sync/contract"

// The two values of a series, as an account checks them. A part that nobody knows is a
// newer rule or a newer name: refused, and never dropped, or it would say another thing.

/** An account computes no date, so it takes every zone that is written like one. */
export const isRepeat = (value: Json): boolean =>
  readRepeat(value, () => ({})) !== null

export function isDateOf(value: Json): boolean {
  if (typeof value !== "object" || value === null) return false
  const { event, day, ...rest } = value as { readonly [name: string]: Json }
  return (
    typeof event === "string" &&
    event !== "" &&
    isDay(day) &&
    Object.keys(rest).length === 0
  )
}
