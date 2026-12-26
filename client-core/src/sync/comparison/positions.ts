import { ACCOUNT_LIMITS } from "../../limits"

const DIGITS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz"
const LAST_DIGIT = "z"
/** Never the first digit at the end: nothing fits between "W" and "W0". */
const MIDDLE_DIGIT = "V"

export const isPosition = (value: unknown): value is string =>
  typeof value === "string" && /^[0-9A-Za-z]+$/u.test(value)

/** Byte by byte. These characters have one byte each. */
export const comparePositions = (a: string, b: string) =>
  a < b ? -1 : a > b ? 1 : 0

function writeNumber(value: number, width: number) {
  let text = ""
  let rest = value
  while (text.length < width) {
    text = `${DIGITS.charAt(rest % DIGITS.length)}${text}`
    rest = Math.floor(rest / DIGITS.length)
  }
  return text
}

/**
 * `count` positions after `last`, "" for none, in order, with room between two of
 * them. Null when `last` leaves no room, which only a damaged list does.
 */
export function placeAfter(last: string, count: number): string[] | null {
  const index = Array.from(last).findIndex((digit) => digit !== LAST_DIGIT)
  const next = DIGITS.charAt(DIGITS.indexOf(last.charAt(index)) + 1)
  const start =
    index === -1 ? `${last}${MIDDLE_DIGIT}` : `${last.slice(0, index)}${next}`
  let width = 1
  while (DIGITS.length ** width < count) width += 1
  if (start.length + width + 1 > ACCOUNT_LIMITS.texts.task.position) return null
  return Array.from(
    { length: count },
    (_, rank) => `${start}${writeNumber(rank, width)}${MIDDLE_DIGIT}`,
  )
}
