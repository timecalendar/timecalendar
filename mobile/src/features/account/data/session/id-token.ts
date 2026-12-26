import { getPerson, type SignInIdentity } from "@timecalendar/client-core/sync"

import type { Attempt } from "./attempt"

// The address Apple gives when a student hides theirs. It would tell them nothing.
const HIDDEN_BY_APPLE = /@privaterelay\.appleid\.com$/i

/**
 * A phone set to another time zone by hand is some hours off, and nothing breaks. A
 * day off is a wrong date.
 */
const CLOCK_TOLERANCE_MS = 12 * 60 * 60 * 1_000

type Claims = Readonly<Record<string, unknown>>

/** Of a token that came from the login server. */
export function readClaims(token: string): Claims | null {
  try {
    const part = token.split(".")[1] ?? ""
    const binary = atob(part.replaceAll("-", "+").replaceAll("_", "/"))
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0))
    return JSON.parse(new TextDecoder().decode(bytes)) as Claims
  } catch {
    return null
  }
}

const isFor = (audience: unknown, client: string): boolean =>
  Array.isArray(audience) ? audience.includes(client) : audience === client

/**
 * Reads who signed in. The token came straight from the login server over HTTPS, so its
 * signature proves nothing more (OpenID Connect Core, 3.1.3.7). The rest is checked.
 */
export function readIdToken(
  token: string | null,
  attempt: Attempt,
  clientId: string,
): SignInIdentity | "wrongClock" | null {
  const claims = token === null ? null : readClaims(token)
  if (
    claims?.iss !== attempt.issuer ||
    claims.nonce !== attempt.nonce ||
    !isFor(claims.aud, clientId) ||
    typeof claims.sub !== "string" ||
    typeof claims.iat !== "number"
  ) {
    return null
  }
  if (Math.abs(Date.now() - claims.iat * 1_000) > CLOCK_TOLERANCE_MS) {
    return "wrongClock"
  }
  const { email, identity_provider: provider } = claims
  return {
    person: getPerson(attempt.issuer, claims.sub),
    // What the student really used: the page of the email also offers the others.
    method: provider === "google" || provider === "apple" ? provider : "email",
    address:
      typeof email === "string" && !HIDDEN_BY_APPLE.test(email) ? email : null,
  }
}
