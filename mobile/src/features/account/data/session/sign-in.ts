import { onlineManager } from "@tanstack/react-query"
import { openAuthSessionAsync } from "expo-web-browser"

import {
  checkLoginServer,
  type LoginSession,
  requestTokens,
  revokeSession,
  type Tokens,
} from "@/api/login-server"
import { OIDC_CLIENT_ID } from "@/config/oidc"
import type { AppleConfirmation } from "@/features/account/data/leaving/account-server"
import {
  endSessions,
  rememberSessionToEnd,
} from "@/features/account/data/leaving/session-endings"
import { recordUnknownError } from "@/firebase"
import i18n from "@/i18n"

import {
  type Attempt,
  createAttempt,
  getSignInPage,
  keepAttempt,
  type Purpose,
  type SignInMethod,
  takeAttempt,
} from "./attempt"
import { readIdToken } from "./id-token"
import { getIssuer, getRedirectUri, isRedirectUri } from "./login-settings"
import type { PhoneSession } from "./phone-session"

/** Each result except the first two has its sentence in screens.md. */
export type SignInResult =
  | "signedIn"
  /** The student closed the sign-in page. */
  | "closed"
  | "offline"
  | "wrongClock"
  | "unavailable"
  | "failed"

export type SignInStatus = {
  /** The sign-in under way. */
  readonly method: SignInMethod | null
  /** How the last one ended. */
  readonly result: SignInResult | null
}

type Return = {
  readonly state: string
  readonly code: string | null
  readonly error: string | null
  readonly issuer: string | null
}

/** Somebody confirmed who they are, and nobody signed in. */
type Confirmed = { readonly token: string }

type VisitResult = SignInResult | Confirmed

type Visit = {
  /** The screen that opened the page waits for it. */
  readonly isAwaited: boolean
  readonly result: Promise<VisitResult>
}

const IDLE: SignInStatus = { method: null, result: null }

/**
 * Android says that the page was closed as soon as the app is in front, sometimes just
 * before the address it was opened with.
 */
const RETURN_AFTER_CLOSE_MS = 1_000

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/** Null when the address is not the one of our sign-in. */
function readReturn(url: string): Return | null {
  if (!isRedirectUri(url)) return null
  const values = new URLSearchParams(url.split("#")[0]?.split("?")[1])
  const state = values.get("state")
  if (!state) return null
  return {
    state,
    code: values.get("code"),
    error: values.get("error"),
    issuer: values.get("iss"),
  }
}

/** Nobody will use this session: it does not stay open for a year. */
async function endUnused(login: LoginSession): Promise<void> {
  try {
    await rememberSessionToEnd(login)
  } catch {
    // Nothing can be kept for later on this phone.
    await revokeSession(login)
  }
  await endSessions()
}

/** Signs in through the browser of the phone, with a code and PKCE. */
export function createSignIn(session: PhoneSession) {
  let status = IDLE
  let running: Promise<SignInResult> | null = null
  let confirming: Promise<AppleConfirmation> | null = null
  /** The `state` of the page that somebody waits for. */
  let awaited: string | null = null
  /** By `state`: the system may give the same return twice. */
  const visits = new Map<string, Promise<Visit | null>>()
  const listeners = new Set<() => void>()

  function show(next: SignInStatus): void {
    status = next
    for (const listener of listeners) listener()
  }

  const withoutServer = (server: "trouble" | "noAnswer"): SignInResult =>
    server === "noAnswer" && !onlineManager.isOnline()
      ? "offline"
      : "unavailable"

  async function finish(
    attempt: Attempt,
    answer: Return,
  ): Promise<VisitResult> {
    const { issuer, verifier } = attempt
    // The answer of another login server, or the app has changed server meanwhile.
    if (answer.issuer !== null && answer.issuer !== issuer) return "failed"
    if (issuer !== getIssuer()) return "failed"
    // Also what the login server says after "back" on one of its error pages.
    if (answer.error === "access_denied") return "closed"
    if (answer.error || !answer.code) return "failed"

    const tokens = await requestTokens(issuer, {
      grant_type: "authorization_code",
      client_id: OIDC_CLIENT_ID,
      redirect_uri: getRedirectUri(),
      code: answer.code,
      code_verifier: verifier,
    })
    if (tokens.status === "refused") return "failed"
    if (tokens.status !== "tokens") return withoutServer(tokens.status)

    const login: LoginSession = {
      issuer,
      clientId: OIDC_CLIENT_ID,
      refreshToken: tokens.tokens.refreshToken,
    }
    const result = await accept(attempt, login, tokens.tokens)
    if (result !== "signedIn" && typeof result === "string") {
      void endUnused(login)
    }
    return result
  }

  async function accept(
    attempt: Attempt,
    login: LoginSession,
    tokens: Tokens,
  ): Promise<VisitResult> {
    const identity = readIdToken(tokens.idToken, attempt, OIDC_CLIENT_ID)
    if (identity === null) return "failed"
    if (attempt.purpose === "confirm") {
      // Its end waits for the next connection: our server still needs its token.
      await rememberSessionToEnd(login)
      return { token: tokens.accessToken }
    }
    if (identity === "wrongClock") return "wrongClock"
    return (await session.save(login, identity, tokens)) ? "signedIn" : "failed"
  }

  async function conclude(answer: Return): Promise<Visit | null> {
    const isAwaited = awaited === answer.state
    const attempt = await takeAttempt(answer.state).catch((error: unknown) => {
      recordUnknownError(error, "account/sign-in-attempt")
      return null
    })
    if (!attempt) return null
    // The sheet that wanted it is gone, and a deletion never goes on by itself.
    if (attempt.purpose === "confirm" && !isAwaited) {
      return { isAwaited, result: Promise.resolve("closed") }
    }
    const result = finish(attempt, answer).catch((error: unknown) => {
      recordUnknownError(error, "account/sign-in")
      return "failed" as const
    })
    if (!isAwaited) {
      show({ method: attempt.method, result: null })
      void result.then((value) => {
        if (typeof value === "string") show({ method: null, result: value })
      })
    }
    return { isAwaited, result }
  }

  /**
   * Gives a return of the browser to the attempt it answers. Null when it answers none:
   * not ours, already used, or made up by another app.
   */
  function receive(url: string): Promise<Visit | null> {
    const answer = readReturn(url)
    if (!answer) return Promise.resolve(null)
    const known = visits.get(answer.state)
    if (known) return known
    const visit = conclude(answer)
    visits.set(answer.state, visit)
    return visit
  }

  async function visitPage(
    method: SignInMethod,
    purpose: Purpose,
  ): Promise<VisitResult> {
    if (!onlineManager.isOnline()) return "offline"
    const issuer = getIssuer()
    const server = await checkLoginServer(issuer)
    if (server !== "up") return withoutServer(server)

    const attempt = createAttempt(issuer, method, purpose)
    await keepAttempt(attempt)
    awaited = attempt.state
    const page = await openAuthSessionAsync(
      await getSignInPage(attempt, i18n.language),
      getRedirectUri(),
    )
    if (page.type === "success") {
      return (await receive(page.url))?.result ?? "failed"
    }
    await wait(RETURN_AFTER_CLOSE_MS)
    // The attempt stays: the page may still be open, and its return is then late.
    awaited = null
    return (await visits.get(attempt.state))?.result ?? "closed"
  }

  async function run(method: SignInMethod): Promise<SignInResult> {
    show({ method, result: null })
    const visit = await visitSafely(method, "signIn")
    const result = typeof visit === "string" ? visit : "failed"
    show({ method: null, result })
    return result
  }

  async function visitSafely(
    method: SignInMethod,
    purpose: Purpose,
  ): Promise<VisitResult> {
    try {
      return await visitPage(method, purpose)
    } catch (error) {
      recordUnknownError(error, "account/sign-in")
      return "failed"
    } finally {
      awaited = null
    }
  }

  async function confirm(): Promise<AppleConfirmation> {
    const result = await visitSafely("apple", "confirm")
    if (typeof result !== "string") {
      return { status: "confirmed", token: result.token }
    }
    return { status: result === "closed" ? "refused" : "failed" }
  }

  return {
    receive,
    getStatus: () => status,
    subscribe: (listener: () => void) => {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
    /** One at a time: a second tap waits for the first page. */
    signIn: (method: SignInMethod): Promise<SignInResult> => {
      running ??= run(method).finally(() => {
        running = null
      })
      return running
    },
    /** Apple's page again, before a deletion. The session of the phone stays as it is. */
    confirmWithApple: (): Promise<AppleConfirmation> => {
      confirming ??= confirm().finally(() => {
        confirming = null
      })
      return confirming
    },
    /** The result was read, or acted on. */
    clearResult: (): void => {
      if (status.result !== null) show(IDLE)
    },
  }
}

export type SignIn = ReturnType<typeof createSignIn>
