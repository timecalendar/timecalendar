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
//   the next one not yet. Only that sign-in and a sign-out change the session then.
// - Memory changes after the last write of a sign-in, and the disk never has the name of
//   one student beside the token of another. A full phone can refuse any write.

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
  /** Who comes back when this sign-in is undone. */
  let before: SignInIdentity | null = null
  /** False: the disk says nobody, and gets the name once secure storage has `held`. */
  let isNamed = true
  /** The refresh token of a sign-in that was not kept. Secure storage may have it. */
  let notKept: string | null = null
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
      before = readIdentityBefore()
      state = identity ? { status, identity } : SIGNED_OUT
    }
    return state
  }

  function setState(next: SessionState): void {
    state = next
    for (const listener of listeners) listener()
  }

  /** Tells the disk who is signed in. When it refuses, `saveHeld` tries again. */
  function writeName(): void {
    const current = getState()
    try {
      if (current.status === "signedOut") eraseIdentity()
      else if (current.status === "ended") writeEndedIdentity(current.identity)
      else writeIdentity(current.identity, before)
      isNamed = true
    } catch (error) {
      isNamed = false
      recordUnknownError(error, "account/session-name")
    }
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
    isNamed = true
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
    if (stored && stored.refreshToken !== notKept) {
      held = stored
      if (!isNamed) writeName()
      return
    }
    // The data came to another phone, and secrets never follow. Or a sign-in that was
    // not kept took the place of a session that nobody had read.
    showEnded(current.identity)
    if (stored) await erase(stored, [SECURE_KEYS.phoneSession])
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
    if (isSaved) {
      if (!isNamed) writeName()
      return true
    }
    const mine = generation
    const session = held
    try {
      await change(async () => {
        if (generation !== mine) return
        // A name left there is not the one of this session.
        if (!isNamed) eraseIdentity()
        await setSecret(SECURE_KEYS.phoneSession, JSON.stringify(session))
      })
      if (generation !== mine) return false
      isSaved = true
      if (!isNamed) writeName()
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
    const shown = hasJoined(identity) ? identity : before
    before = null
    state = shown ? { status: "ended", identity: shown } : SIGNED_OUT
    writeName()
    setState(state)
  }

  async function end(): Promise<void> {
    const current = getState()
    begin(null)
    if (current.status !== "signedOut") showEnded(current.identity)
    await erase(null, [SECURE_KEYS.phoneSession])
  }

  /**
   * Erases the tokens. `session` first waits in a place of its own until the login
   * server has ended it, `undefined` is the one in secure storage. False: they are still
   * there, and the next start erases a token without a name.
   */
  async function erase(
    session: LoginSession | null | undefined,
    keys: readonly SecureKey[] = [SECURE_KEYS.phoneSession, SECURE_KEYS.signIn],
  ): Promise<boolean> {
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
      return true
    } catch (error) {
      recordUnknownError(error, "account/session-erase")
      return false
    }
  }

  /**
   * Leaves this session. Everything that says who is signed in changes before the first
   * wait: a kill or another sign-in just after finds a phone that has left.
   */
  function leave(showNext: () => void): Promise<boolean> {
    const session = held ?? undefined
    begin(null)
    showNext()
    return erase(session)
  }

  /**
   * Erases the session here. `endPhoneSession` then tells the login server. The student
   * leaves whatever the disk answers: a name that stays there without a token signs
   * nobody in. Rejects when both stay, so that whoever asked asks again.
   */
  async function forget(): Promise<void> {
    const left = leave(() => {
      before = null
      state = SIGNED_OUT
      writeName()
      setState(state)
    })
    const mine = generation
    const isErased = await left
    if (generation !== mine || isNamed) return
    writeName()
    if (!isNamed && !isErased) throw new Error("The session is still here")
  }

  /** The sign-in was not kept: its session leaves, and the one before is back. */
  async function giveBack(next: LoginSession, mine: number): Promise<void> {
    isNamed = false
    notKept = next.refreshToken
    if (getState().status !== "signedIn") {
      // No token belongs beside this name.
      writeName()
      checking = null
      await erase(undefined, [SECURE_KEYS.phoneSession])
      return
    }
    if (!held) {
      // Nobody has read the session from before. This start says if it is still there.
      checking = null
      void start()
      return
    }
    // A write that was refused can be there all the same, and reach the disk later.
    const stored = await getSecret(SECURE_KEYS.phoneSession).then(
      parseSession,
      () => null,
    )
    if (generation !== mine) return
    if (stored && stored.refreshToken !== notKept) return writeName()
    await rememberSessionToEnd(next).catch((error: unknown) =>
      recordUnknownError(error, "account/session-to-end"),
    )
    if (generation !== mine) return
    isSaved = false
    await saveHeld()
  }

  async function keep(
    session: LoginSession,
    identity: SignInIdentity,
    tokens: Tokens,
  ): Promise<boolean> {
    const last = getState()
    const nextBefore =
      last.status !== "signedOut" && hasJoined(last.identity)
        ? last.identity
        : before
    generation += 1
    const mine = generation
    // From here the session is known. A start that read secure storage now could take
    // the one of the student before.
    checking = Promise.resolve(true)
    try {
      // The identity goes first and comes back last. Cut in the middle, the phone has a
      // token without a name, which the next start erases, never one with a wrong name.
      eraseIdentity()
      await change(async () => {
        if (generation !== mine) return
        await setSecret(SECURE_KEYS.phoneSession, JSON.stringify(session))
      })
      // Somebody signed out meanwhile.
      if (generation !== mine) return false
      writeIdentity(identity, nextBefore)
    } catch (error) {
      recordUnknownError(error, "account/session-save")
      if (generation === mine) await giveBack(session, mine)
      return false
    }
    const replaced = held
    begin(session)
    before = nextBefore
    keepAccess(tokens)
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
      await saving
    },
    forget,
    /** The student goes back to where the phone was before the last sign-in. */
    undoSignIn: async (): Promise<void> => {
      const current = getState()
      if (saving || current.status !== "signedIn") return
      if (!hasJoined(current.identity))
        await leave(() => showEnded(current.identity))
    },
    /**
     * The data of this phone is now the one of this student's account. `person` leaves
     * the disk: the sync engine alone keeps what it needs of it. `student` is the one
     * whose joining ended: it says nothing about somebody who signed in since.
     *
     * The data is there, so the student has joined even when the disk refuses to say it.
     * The next start then finds the data, and says it again.
     */
    markJoined: (student: SessionState): void => {
      const current = getState()
      if (saving || current !== student) return
      if (current.status !== "signedIn" || hasJoined(current.identity)) return
      const identity = { ...current.identity, person: "" }
      try {
        writeIdentity(identity)
      } catch (error) {
        recordUnknownError(error, "account/session-joined")
      }
      before = null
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
