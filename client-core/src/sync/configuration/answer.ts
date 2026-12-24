import type { ClientConfiguration } from "../contract"
import { isVersion } from "./versions"

const partOf = (value: unknown, name: string): unknown =>
  typeof value === "object" && value !== null
    ? (value as Record<string, unknown>)[name]
    : undefined

/** A version, null for no limit, or undefined when it means nothing to us. */
function readMinimum(value: unknown): string | null | undefined {
  if (value === null) return null
  return typeof value === "string" && isVersion(value) ? value : undefined
}

/**
 * Reads the answer of `GET /v1/client-configuration`, or the one an app kept.
 * Null when a field is missing or strange: nothing is guessed. What a later
 * server adds is ignored.
 */
export function readConfiguration(answer: unknown): ClientConfiguration | null {
  const sync = partOf(answer, "sync")
  const signIn = partOf(answer, "signIn")
  const enabled = partOf(sync, "enabled")
  const syncMinimum = readMinimum(partOf(sync, "minimumVersion"))
  const offered = partOf(signIn, "offered")
  const signInMinimum = readMinimum(partOf(signIn, "minimumVersion"))
  const newAccounts = partOf(partOf(answer, "newAccounts"), "enabled")

  if (
    typeof enabled !== "boolean" ||
    typeof offered !== "boolean" ||
    typeof newAccounts !== "boolean" ||
    syncMinimum === undefined ||
    signInMinimum === undefined
  )
    return null
  return {
    sync: { enabled, minimumVersion: syncMinimum },
    signIn: { offered, minimumVersion: signInMinimum },
    newAccounts: { enabled: newAccounts },
  }
}

/**
 * What the app keeps after asking again. Give it what it kept, as it was stored,
 * and the body of a `200`, or null when there was none: without a network, or
 * with an answer that cannot be read, the last one stays.
 */
export const keepConfiguration = (
  kept: unknown,
  answer: unknown,
): ClientConfiguration | null =>
  readConfiguration(answer) ?? readConfiguration(kept)
