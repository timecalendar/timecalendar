import type { SignInIdentity } from "@timecalendar/client-core/sync"
import {
  CryptoDigestAlgorithm,
  CryptoEncoding,
  digestStringAsync,
  getRandomBytes,
} from "expo-crypto"

import { toQuery } from "@/api/login-server"
import { OIDC_CLIENT_ID } from "@/config/oidc"
import {
  getSecret,
  removeSecret,
  SECURE_KEYS,
  setSecret,
} from "@/storage/secure"

import { getRedirectUri } from "./login-settings"

export type SignInMethod = SignInIdentity["method"]

/** "confirm": who is there, before a deletion. The session of the phone is not touched. */
export type Purpose = "signIn" | "confirm"

/**
 * One visit to the sign-in page. It is kept in secure storage, because Android may stop
 * the app while the student types a password: the return then opens another process.
 */
export type Attempt = {
  readonly issuer: string
  readonly method: SignInMethod
  readonly purpose: Purpose
  /** Comes back with the answer: a return without it is not ours. */
  readonly state: string
  /** Comes back in the ID token. */
  readonly nonce: string
  /** PKCE: only this phone can use the code. */
  readonly verifier: string
  /** Milliseconds since 1970. */
  readonly startedAt: number
}

/** The page of the login server is over long before. */
const LONGEST_MS = 60 * 60 * 1_000

/** 32 random bytes, in letters that need no escaping. */
const newSecret = (): string =>
  Array.from(getRandomBytes(32), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("")

export const createAttempt = (
  issuer: string,
  method: SignInMethod,
  purpose: Purpose,
): Attempt => ({
  issuer,
  method,
  purpose,
  state: newSecret(),
  nonce: newSecret(),
  verifier: newSecret(),
  startedAt: Date.now(),
})

export async function getSignInPage(
  { issuer, method, state, nonce, verifier }: Attempt,
  language: string,
): Promise<string> {
  const challenge = await digestStringAsync(
    CryptoDigestAlgorithm.SHA256,
    verifier,
    { encoding: CryptoEncoding.BASE64 },
  )
  const query = toQuery({
    client_id: OIDC_CLIENT_ID,
    redirect_uri: getRedirectUri(),
    response_type: "code",
    scope: "openid email offline_access",
    state,
    nonce,
    code_challenge: challenge
      .replaceAll("+", "-")
      .replaceAll("/", "_")
      .replaceAll("=", ""),
    code_challenge_method: "S256",
    // Never `prompt=login`, which would travel to Google and Apple. This one asks
    // again when somebody else is still signed in in the browser (D07).
    max_age: "0",
    ui_locales: language,
    // Opens Google or Apple directly.
    ...(method !== "email" && { kc_idp_hint: method }),
  })
  return `${issuer}/protocol/openid-connect/auth?${query}`
}

export const keepAttempt = (attempt: Attempt): Promise<void> =>
  setSecret(SECURE_KEYS.signIn, JSON.stringify(attempt))

/** The attempt this return answers, once: a second return, or a late one, finds nothing. */
export async function takeAttempt(state: string): Promise<Attempt | null> {
  const raw = await getSecret(SECURE_KEYS.signIn)
  if (raw === null) return null
  let attempt: Attempt
  try {
    attempt = JSON.parse(raw) as Attempt
  } catch {
    return null
  }
  // Another app may open our address with anything: the real return still works.
  if (attempt.state !== state) return null
  await removeSecret(SECURE_KEYS.signIn)
  // Also refused with a clock that was set back, and for an attempt of an older version.
  const age = Date.now() - attempt.startedAt
  return age >= 0 && age <= LONGEST_MS ? attempt : null
}
