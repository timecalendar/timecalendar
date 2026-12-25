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

/** A server of before has no such part, and an account does not depend on it. */
function readRepeatOffer(value: unknown): ClientConfiguration["repeat"] {
  const offered = partOf(value, "offered")
  const minimumVersion = readMinimum(partOf(value, "minimumVersion"))
  return typeof offered === "boolean" && minimumVersion !== undefined
    ? { offered, minimumVersion }
    : { offered: false, minimumVersion: null }
}

/**
 * Reads the answer of `GET /v1/client-configuration`, or the one an app kept.
 * Null when a field is missing or strange: nothing is guessed. Only `repeat` is then
 * read as not offered. What a later server adds is ignored.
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
    repeat: readRepeatOffer(partOf(answer, "repeat")),
  }
}

const isObject = (value: unknown): boolean =>
  typeof value === "object" && value !== null && !Array.isArray(value)

/**
 * What the app keeps after asking again. Give it what it kept, as it was stored,
 * and the body of a `200`, or null when there was none: without a network, or
 * with an answer that cannot be read, the last one stays. `repeat` is read on its
 * own: turned off in an answer whose other parts are strange, it is off.
 */
export function keepConfiguration(
  kept: unknown,
  answer: unknown,
): ClientConfiguration | null {
  const last = readConfiguration(answer) ?? readConfiguration(kept)
  return last && isObject(answer)
    ? { ...last, repeat: readRepeatOffer(partOf(answer, "repeat")) }
    : last
}
