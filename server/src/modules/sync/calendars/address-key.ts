import { createHash } from "node:crypto"

/** Where a calendar comes from. All three decide what its classes are. */
export interface CalendarSource {
  url: string
  schoolId: string | null
  /** The import settings. They may hold a password. */
  customData: unknown
}

/**
 * The same address written in two ways. `http` and `https` stay different, and
 * so do two orders of the same parameters: when in doubt, two calendars.
 */
export const cleanAddress = (url: string): string => {
  const address = url.trim().replace(/^webcal:/iu, "https:")
  if (!URL.canParse(address)) return address
  const parsed = new URL(address)
  parsed.hash = ""
  return parsed.href
}

/** The order of the names in an object says nothing. */
const inOrder = (_name: string, value: unknown): unknown =>
  typeof value === "object" && value !== null && !Array.isArray(value)
    ? Object.fromEntries(
        Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1)),
      )
    : value

/**
 * Two calendars of one account are the same when their keys are equal. The
 * account is in the hash, so the keys of two accounts say nothing together.
 */
export const addressKeyOf = (
  accountId: string,
  { url, schoolId, customData }: CalendarSource,
): string =>
  createHash("sha256")
    .update(
      JSON.stringify(
        [accountId, cleanAddress(url), schoolId, customData ?? null],
        inOrder,
      ),
    )
    .digest("hex")
