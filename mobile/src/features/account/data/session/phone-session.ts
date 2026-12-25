import { onlineManager } from "@tanstack/react-query"
import type { SignInIdentity } from "@timecalendar/client-core/sync"

import {
  type LoginSession,
  requestTokens,
  type TokenAnswer,
  type Tokens,
} from "@/api/login-server"
import { ApiError } from "@/api/mutator"
import { rememberSessionToEnd } from "@/features/account/data/leaving/session-endings"
import { recordUnknownError } from "@/firebase"
import {
  getSecret,
  removeSecret,
  SECURE_KEYS,
  type SecureKey,
  setSecret,
} from "@/storage/secure"

import {
  eraseIdentity,
  hasJoined,
  hasSessionEnded,
  readIdentity,
  readIdentityBefore,
  writeEndedIdentity,
  writeIdentity,
} from "./identity"
import { getIssuer } from "./login-settings"

// The one owner of the tokens of this phone (D07). Nobody else reads or refreshes them.
//
// - Secure storage gives three answers: a session, none, or "cannot tell". The last one
//   decides nothing: it never signs out and never erases.
// - Only `invalid_grant` ends a session. All the rest means "later".
// - A refresh token changes at each use, and the login server accepts the last one three
//   times. So the new one is saved before anybody works with what came with it.
// - A sign-in counts once it has joined an account. Until then it can only be undone.
// - While a sign-in is being kept, nobody has a token: the student before no longer,
//   the next one not yet.

export type SessionState =
  | { readonly status: "signedOut" }
  | { readonly status: "signedIn"; readonly identity: SignInIdentity }
  /** Ended by the login server, or not copied to this phone: sign in again. */
  | { readonly status: "ended"; readonly identity: SignInIdentity }

type NoToken =
  /** Nobody is signed in. */
  | { readonly status: "none" }
  /** No network, a login server in trouble, or a storage that cannot be read. */
  | { readonly status: "later" }

export type AccessToken =
  | { readonly status: "token"; readonly token: string }
  | NoToken

const SIGNED_OUT: SessionState = { status: "signedOut" }
const NONE = { status: "none" } as const
const LATER = { status: "later" } as const

/** The waits before the same refresh is repeated: twice at most, without an answer. */
const REPEAT_AFTER_MS = [1_000, 3_000]

/** An access token is no longer used this long before its end. */
const MARGIN_MS = 30_000

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

function parseSession(raw: string | null): LoginSession | null {
  if (raw === null) return null
  try {
    const value = JSON.parse(raw) as LoginSession
    const { issuer, clientId, refreshToken } = value
    return [issuer, clientId, refreshToken].every((v) => typeof v === "string")
      ? { issuer, clientId, refreshToken }
      : null
  } catch {
    return null
  }
}

export function createPhoneSession() {
  let state: SessionState | undefined
  /** What the login server knows. `isSaved` false: secure storage has the one before. */
  let held: LoginSession | null = null
  let isSaved = true
  let access: { token: string; expiresAt: number } | null = null
  /** Changes at each sign-in and sign-out. Work that started before does nothing. */
  let generation = 0
  let checking: Promise<boolean> | null = null
  let refreshing: Promise<AccessToken> | null = null
  let writing: Promise<unknown> = Promise.resolve()
  /** The sign-in that is being kept. The state is still the one before it. */
  let saving: Promise<boolean> | null = null
  const listeners = new Set<() => void>()

  /** Read at the first use, after a change of server has been finished. */
  function getState(): SessionState {
    if (!state) {
      const identity = readIdentity()
      const status = hasSessionEnded() ? "ended" : "signedIn"
      state = identity ? { status, identity } : SIGNED_OUT
    }
    return state
  }

  function setState(next: SessionState): void {
    state = next
    for (const listener of listeners) listener()
  }

  /** One write at a time, so an erase comes after a save that was under way. */
  function change(work: () => Promise<unknown>): Promise<unknown> {
    const next = writing.then(work)
    writing = next.catch(() => undefined)
    return next
  }

  function begin(session: LoginSession | null): number {
    generation += 1
    held = session
    isSaved = true
    access = null
    return generation
  }

  const isFresh = () => access !== null && access.expiresAt > Date.now()

  function keepAccess({ accessToken, expiresIn }: Tokens): void {
    const expiresAt = Date.now() + expiresIn * 1_000 - MARGIN_MS
    access = { token: accessToken, expiresAt }
  }

  async function compareStorages(): Promise<void> {
    const mine = generation
    const stored = parseSession(await getSecret(SECURE_KEYS.phoneSession))
    if (generation !== mine) return
    const current = getState()
    if (stored && stored.issuer !== getIssuer()) return forget()
    if (current.status !== "signedIn") {
      // Left by an installation that was removed, or by a sign-in or a sign-out that
      // was cut.
      if (stored) await erase(stored, [SECURE_KEYS.phoneSession])
      return
    }
    if (stored) held = stored
    // The data came to another phone, and secrets never follow.
    else showEnded(current.identity)
  }

  /** Once at each start. False when secure storage cannot be read, to ask again. */
  function start(): Promise<boolean> {
    if (checking) return checking
    const own = compareStorages().then(
      () => true,
      (error: unknown) => {
        recordUnknownError(error, "account/session-read")
        // A sign-in made since then knows the session by itself.
        if (checking === own) checking = null
        return false
      },
    )
    checking = own
    return own
  }

  async function saveHeld(): Promise<boolean> {
    if (isSaved) return true
    const mine = generation
    const session = held
    try {
      await change(async () => {
        if (generation !== mine) return
        await setSecret(SECURE_KEYS.phoneSession, JSON.stringify(session))
      })
      if (generation !== mine) return false
      isSaved = true
      return true
    } catch (error) {
      recordUnknownError(error, "account/session-save")
      return false
    }
  }

  async function askNewTokens(
    session: LoginSession,
    mine: number,
  ): Promise<TokenAnswer> {
    const ask = () =>
      requestTokens(session.issuer, {
        grant_type: "refresh_token",
        client_id: session.clientId,
        refresh_token: session.refreshToken,
      })
    let answer = await ask()
    for (const ms of REPEAT_AFTER_MS) {
      if (answer.status !== "noAnswer") break
      await wait(ms)
      if (generation !== mine || !onlineManager.isOnline()) break
      answer = await ask()
    }
    return answer
  }

  async function refresh(): Promise<AccessToken> {
    if (!(await start()) || saving) return LATER
    const mine = generation
    if (!held) return NONE
    // Without a place for the next token, asking for one could lose the session.
    if (!(await saveHeld())) return LATER
    if (access && isFresh()) return { status: "token", token: access.token }
    if (!onlineManager.isOnline()) return LATER

    const answer = await askNewTokens(held, mine)
    if (generation !== mine) return LATER
    if (answer.status === "refused" && answer.error === "invalid_grant") {
      await end()
      return NONE
    }
    if (answer.status !== "tokens") return LATER
    held = { ...held, refreshToken: answer.tokens.refreshToken }
    isSaved = false
    keepAccess(answer.tokens)
    if (!(await saveHeld())) return LATER
    return { status: "token", token: answer.tokens.accessToken }
  }

  /** `refused`: the token our server has just refused, not to be given again. */
  function getAccessToken(refused?: string): Promise<AccessToken> {
    if (saving) return Promise.resolve(LATER)
    if (access?.token === refused) access = null
    if (access && isSaved && isFresh()) {
      return Promise.resolve({ status: "token", token: access.token })
    }
    refreshing ??= refresh().finally(() => {
      refreshing = null
    })
    return refreshing
  }

  /** The session is over. One that joined nothing leaves as if it never came. */
  function showEnded(identity: SignInIdentity): void {
    const shown = hasJoined(identity) ? identity : readIdentityBefore()
    if (shown) writeEndedIdentity(shown)
    else eraseIdentity()
    setState(shown ? { status: "ended", identity: shown } : SIGNED_OUT)
  }

  async function end(): Promise<void> {
    const current = getState()
    begin(null)
    if (current.status !== "signedOut") showEnded(current.identity)
    await erase(null, [SECURE_KEYS.phoneSession])
  }

  /**
   * Erases the tokens. `session` first waits in a place of its own until the login
   * server has ended it, `undefined` is the one in secure storage. A failure is
   * repaired by the next start, which finds a token without a name.
   */
  async function erase(
    session: LoginSession | null | undefined,
    keys: readonly SecureKey[] = [SECURE_KEYS.phoneSession, SECURE_KEYS.signIn],
  ): Promise<void> {
    try {
      await change(async () => {
        try {
          const left =
            session === undefined
              ? parseSession(await getSecret(SECURE_KEYS.phoneSession))
              : session
          if (left) await rememberSessionToEnd(left)
        } catch (error) {
          // The student leaves all the same.
          recordUnknownError(error, "account/session-to-end")
        }
        await Promise.all(keys.map(removeSecret))
      })
    } catch (error) {
      recordUnknownError(error, "account/session-erase")
    }
  }

  /**
   * Leaves this session. Everything that says who is signed in changes before the first
   * wait: a kill or another sign-in just after finds a phone that has left.
   */
  function leave(showNext: () => void): Promise<void> {
    const session = held ?? undefined
    begin(null)
    showNext()
    return erase(session)
  }

  /** Erases the session here. `endPhoneSession` then tells the login server. */
  const forget = (): Promise<void> =>
    leave(() => {
      eraseIdentity()
      setState(SIGNED_OUT)
    })

  async function keep(
    session: LoginSession,
    identity: SignInIdentity,
    tokens: Tokens,
  ): Promise<boolean> {
    const last = readIdentity()
    const beforeLast = readIdentityBefore()
    const hadEnded = hasSessionEnded()
    generation += 1
    const mine = generation
    // From here the session is known. A start that read secure storage now could take
    // the one of the student before.
    checking = Promise.resolve(true)
    // The identity goes first and comes back last. Cut in the middle, the phone has a
    // token without a name, which the next start erases, never one with a wrong name.
    eraseIdentity()
    try {
      await change(async () => {
        if (generation !== mine) return
        await setSecret(SECURE_KEYS.phoneSession, JSON.stringify(session))
      })
    } catch (error) {
      recordUnknownError(error, "account/session-save")
      if (generation !== mine) return false
      // Secure storage still has the session from before, if there was one.
      if (last && hadEnded) writeEndedIdentity(last)
      else if (last) writeIdentity(last, beforeLast)
      if (!held) checking = null
      return false
    }
    // Somebody signed out meanwhile.
    if (generation !== mine) return false
    const replaced = held
    begin(session)
    keepAccess(tokens)
    writeIdentity(identity, last && hasJoined(last) ? last : beforeLast)
    saving = null
    setState({ status: "signedIn", identity })
    if (replaced)
      rememberSessionToEnd(replaced).catch((error: unknown) =>
        recordUnknownError(error, "account/session-to-end"),
      )
    return true
  }

  /**
   * After a sign-in. False when it could not be kept: nothing changed here. One at a
   * time: a second one would not know what to give back.
   */
  function save(...signIn: Parameters<typeof keep>): Promise<boolean> {
    if (saving) return Promise.resolve(false)
    const own = keep(...signIn).finally(() => {
      if (saving === own) saving = null
    })
    saving = own
    return own
  }

  return {
    getState,
    subscribe: (listener: () => void) => {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
    start,
    save,
    /** Whether a sign-in is being kept. Nothing of the student before may move. */
    isSaving: () => saving !== null,
    /** The end of the sign-in that is being kept, whatever it is. */
    whenSaved: async (): Promise<void> => {
      while (saving) await saving.catch(() => false)
    },
    forget,
    /** The student goes back to where the phone was before the last sign-in. */
    undoSignIn: (): Promise<void> => {
      const current = getState()
      return current.status === "signedIn" && !hasJoined(current.identity)
        ? leave(() => showEnded(current.identity))
        : Promise.resolve()
    },
    /**
     * The data of this phone is now the one of this student's account. `person` leaves
     * the disk: the sync engine alone keeps what it needs of it. `student` is the one
     * whose joining ended: it says nothing about somebody who signed in since.
     */
    markJoined: (student: SessionState): void => {
      const current = getState()
      if (saving || current !== student) return
      if (current.status !== "signedIn" || hasJoined(current.identity)) return
      const identity = { ...current.identity, person: "" }
      writeIdentity(identity)
      setState({ status: "signedIn", identity })
    },
    getAccessToken,

    /** What the login server needs to end the session. Rejects when it cannot tell. */
    read: async (): Promise<LoginSession | null> => {
      if (!(await start())) throw new Error("Secure storage cannot be read")
      return held
    },

    /**
     * Calls our server. A 401 starts one refresh, then the second answer stands: a
     * server that refuses a new token does not end the session. A call never leaves
     * with the token of a student who signed in after it was asked.
     */
    withAccessToken: async <T>(
      call: (token: string) => Promise<T>,
    ): Promise<
      { readonly status: "answered"; readonly value: T } | NoToken
    > => {
      const mine = generation
      const first = await getAccessToken()
      if (first.status !== "token") return first
      if (generation !== mine) return LATER
      try {
        return { status: "answered", value: await call(first.token) }
      } catch (error) {
        if (!(error instanceof ApiError) || error.status !== 401) throw error
      }
      const second = await getAccessToken(first.token)
      if (second.status !== "token") return second
      if (generation !== mine) return LATER
      return { status: "answered", value: await call(second.token) }
    },
  }
}

export type PhoneSession = ReturnType<typeof createPhoneSession>
