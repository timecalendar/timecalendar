import type { ClientConfiguration } from "../contract"
import { isAtLeast } from "./versions"

export type AppIdentity =
  | { readonly platform: "web" }
  /** The version sent in the header `TimeCalendar-Client`. */
  | { readonly platform: "phone"; readonly version: string }

export type Offer = {
  /** False hides everything about an account from a person who is signed out. */
  readonly signIn: boolean
  /** False: a person without an account cannot start one for now. */
  readonly newAccounts: boolean
  /** `updateRequired`: this version of the phone app is too old to sync. */
  readonly sync: "on" | "paused" | "updateRequired"
  /** False hides "Répéter" in the form. An event that repeats shows anyway. */
  readonly repeat: boolean
}

/**
 * What this app may offer, from the configuration it holds. The limits are about
 * the phone app: the website is always the last version.
 *
 * An app that never had a configuration (null) offers neither sign-in nor "Répéter". The
 * server obeys its switches whatever an app believes, so `sync` is then `on`:
 * an app that is signed in asks, and is told.
 */
export function getOffer(
  configuration: ClientConfiguration | null,
  app: AppIdentity,
): Offer {
  if (!configuration)
    return { signIn: false, newAccounts: false, sync: "on", repeat: false }
  const { sync, signIn, newAccounts, repeat } = configuration
  const isAllowed = (minimum: string | null) =>
    minimum === null ||
    app.platform === "web" ||
    isAtLeast(app.version, minimum)

  return {
    signIn: signIn.offered && isAllowed(signIn.minimumVersion),
    newAccounts: newAccounts.enabled,
    sync: getSync(sync.enabled, isAllowed(sync.minimumVersion)),
    repeat: repeat.offered && isAllowed(repeat.minimumVersion),
  }
}

function getSync(isEnabled: boolean, isAllowed: boolean): Offer["sync"] {
  if (!isEnabled) return "paused"
  return isAllowed ? "on" : "updateRequired"
}
