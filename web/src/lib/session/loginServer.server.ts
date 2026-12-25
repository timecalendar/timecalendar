import * as oidc from "openid-client"
import { getPerson } from "@timecalendar/client-core/sync"
import type { SessionTokens, SignInMethod } from "./sessionStore.server"
import type { SessionSettings } from "./settings.server"
import { UnavailableError } from "./unavailable"

export const CALLBACK_PATH = "/auth/callback"

const TIMEOUT_SECONDS = 8

/** What the browser keeps, sealed, while the student is at the login server. */
export interface PendingSignIn {
  state: string
  nonce: string
  verifier: string
}

export interface SignedIn {
  person: string
  tokens: SessionTokens
  /** What the login server says. `null`: only the asked method is known. */
  method: SignInMethod | null
}

/** Where the login server sends the student without a page of its own. */
export type Provider = Exclude<SignInMethod, "email">

const toProvider = (claim: unknown): Provider | null =>
  claim === "google" || claim === "apple" ? claim : null

export interface LoginServer {
  begin(request: {
    lang: "fr" | "en"
    provider: Provider | null
  }): Promise<{ url: string; pending: PendingSignIn }>
  /** `null` when the login server refuses the sign-in. */
  finish(search: string, pending: PendingSignIn): Promise<SignedIn | null>
  /** `null` when the login server ended the session. */
  refresh(refreshToken: string): Promise<SessionTokens | null>
  /** Ends the session of this token at the login server. */
  revoke(refreshToken: string): Promise<void>
}

/** The login server understood the request and says no. */
const isRefusal = (error: unknown) =>
  error instanceof oidc.AuthorizationResponseError ||
  (error instanceof oidc.ResponseBodyError && error.error === "invalid_grant")

const orUnavailable = (error: unknown) => {
  if (isRefusal(error)) return null
  throw new UnavailableError("login server")
}

export function createLoginServer(
  settings: SessionSettings,
  now: () => number,
): LoginServer {
  const redirectUri = `${settings.origin}${CALLBACK_PATH}`
  let discovered: Promise<oidc.Configuration> | null = null

  const configuration = () => {
    discovered ??= oidc
      .discovery(
        new URL(settings.issuer),
        settings.clientId,
        undefined,
        oidc.ClientSecretBasic(settings.clientSecret),
        {
          timeout: TIMEOUT_SECONDS,
          // Only the local login server has an http address.
          execute: settings.issuer.startsWith("http://localhost:")
            ? [oidc.allowInsecureRequests]
            : [],
        },
      )
      .catch(() => {
        discovered = null
        throw new UnavailableError("login server")
      })
    return discovered
  }

  const toTokens = (
    answer: oidc.TokenEndpointResponse & oidc.TokenEndpointResponseHelpers,
  ): SessionTokens => {
    if (!answer.refresh_token) throw new UnavailableError("login server")
    return {
      access: answer.access_token,
      accessUntil: now() + (answer.expiresIn() ?? 0) * 1000,
      refresh: answer.refresh_token,
    }
  }

  return {
    async begin({ lang, provider }) {
      const config = await configuration()
      const pending = {
        state: oidc.randomState(),
        nonce: oidc.randomNonce(),
        verifier: oidc.randomPKCECodeVerifier(),
      }
      const url = oidc.buildAuthorizationUrl(config, {
        redirect_uri: redirectUri,
        // `offline_access`: the login server keeps no session in the browser.
        scope: "openid email offline_access",
        state: pending.state,
        nonce: pending.nonce,
        code_challenge: await oidc.calculatePKCECodeChallenge(pending.verifier),
        code_challenge_method: "S256",
        ui_locales: lang,
        // Whoever signed in there before never signs in again by themselves.
        // Not `prompt=login`: it would travel to Google and Apple.
        max_age: "0",
        ...(provider && { kc_idp_hint: provider }),
      })
      return { url: url.href, pending }
    },

    async finish(search, { state, nonce, verifier }) {
      const config = await configuration()
      const address = new URL(redirectUri)
      address.search = search
      try {
        const answer = await oidc.authorizationCodeGrant(config, address, {
          pkceCodeVerifier: verifier,
          expectedState: state,
          expectedNonce: nonce,
          idTokenExpected: true,
          // No `maxAge`: with 0, the seconds since the password refuse everybody.
        })
        const claims = answer.claims()
        return claims
          ? {
              person: getPerson(claims.iss, claims.sub),
              tokens: toTokens(answer),
              // The student may choose Google or Apple on the login page.
              method: toProvider(claims.identity_provider),
            }
          : null
      } catch (error) {
        return orUnavailable(error)
      }
    },

    async refresh(refreshToken) {
      const config = await configuration()
      try {
        return toTokens(await oidc.refreshTokenGrant(config, refreshToken))
      } catch (error) {
        return orUnavailable(error)
      }
    },

    async revoke(refreshToken) {
      const config = await configuration()
      await oidc
        .tokenRevocation(config, refreshToken, {
          token_type_hint: "refresh_token",
        })
        .catch(() => {
          throw new UnavailableError("login server")
        })
    },
  }
}
