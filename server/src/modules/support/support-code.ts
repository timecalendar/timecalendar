import { isUUID } from "class-validator"

/**
 * What a student reads to support: "0D52-1F3A", the start of the account id.
 * `getSupportCode` of client-core makes the same one, and a test compares them.
 */
export const supportCodeOf = (accountId: string): string => {
  const digits = accountId.replace(/-/g, "").slice(0, 8).toUpperCase()
  return `${digits.slice(0, 4)}-${digits.slice(4)}`
}

export type Wanted =
  | { by: "address"; address: string }
  | { by: "id"; id: string }
  /** The first and the last id with this code. */
  | { by: "code"; from: string; to: string }

/** Null: neither an address, nor a code, nor the id of an account. */
export const readWanted = (typed: string): Wanted | null => {
  const text = typed.trim()
  if (text.includes("@")) return { by: "address", address: text }
  if (isUUID(text)) return { by: "id", id: text.toLowerCase() }
  if (!/^[0-9a-f]{4}[- ]?[0-9a-f]{4}$/i.test(text)) return null
  const start = text.replace(/[- ]/, "").toLowerCase()
  return {
    by: "code",
    from: `${start}-0000-0000-0000-000000000000`,
    to: `${start}-ffff-ffff-ffff-ffffffffffff`,
  }
}
