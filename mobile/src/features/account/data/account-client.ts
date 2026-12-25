import { onlineManager } from "@tanstack/react-query"
import {
  getPerson,
  type JoinStep,
  type NetworkAnswer,
  PHONE_SYNC_FORMAT,
  type SignInIdentity,
  type SyncClient,
  type SyncNetwork,
  type SyncOperation,
  type SyncState,
  type SyncStatus,
  type SyncStorage,
} from "@timecalendar/client-core/sync"
import { compare } from "@timecalendar/client-core/sync/comparison"
import { createSyncClient } from "@timecalendar/client-core/sync/engine"
import { randomUUID } from "expo-crypto"

import { getApiBaseUrl } from "@/api/config"
import { getTaskOrder, syncStorage } from "@/db"
import { saveTaskPositionsAtStart } from "@/features/event-checklists/data"
import { createSyncNetwork } from "@/features/sync/data/network"
import { recordUnknownError } from "@/firebase"

import type { IsResuming } from "./joining"
import type { PhoneSession } from "./session"
import { readClaims } from "./session/id-token"
import { hasJoined } from "./session/identity"

// The sync engine of this phone, held by its session. The engine works on the data that
// is here, whoever is signed in, and this file makes sure that it is the same student.
// Between a sign-in and the end of its joining, the engine may only join.
//
// While a sign-in is being kept, nobody knows yet whose phone it is: no call leaves (the
// session gives no token) and the engine writes nothing. Then either the sign-in failed
// and the work goes on, or the engine leaves the student before, and the joining of the
// next one starts after the last write of the one before.

/** The answer to a call whose joining is over. */
const NO_ANSWER = { status: "none", isOffline: false } as const

/** A joining that [Cancel] or another sign-in ended. Nobody waits for this answer. */
const STOPPED: JoinStep = { step: "failed", reason: "unavailable" }

/** The tasks here have no positions yet, and saving them failed for lack of room. */
const NO_POSITIONS: JoinStep = { step: "failed", reason: "noSpace" }

const JOINING: SyncState = { status: "joining", keeps: syncStorage.keeps }

/** What the data says when the session of its student goes on. */
const NEEDS_SESSION: readonly SyncStatus[] = [
  "upToDate",
  "waiting",
  "itemsRefused",
  "offline",
  "paused",
  "updateRequired",
  "notStarted",
]

/** What only a student who leaves writes: [Keep], [Remove] or the copy set aside. */
function isLeaving(operation: SyncOperation): boolean {
  if (operation.do === "remember") return operation.memory.status === "kept"
  if (operation.do === "erase") return operation.parts.includes("memory")
  return operation.do === "putBack"
}

/**
 * The first start of this version gives positions to the tasks, and a full phone can
 * refuse it. No data of an account comes here before: the positions saved later would
 * go over a move made on another device.
 */
function hasTaskPositions(): boolean {
  if (getTaskOrder() !== "position") saveTaskPositionsAtStart()
  return getTaskOrder() === "position"
}

export type AccountClient = {
  /** For the screens and the sync. A sign-in that has not joined is a joining. */
  readonly client: SyncClient
  /** Whether the data here is that of this student, whose session had ended. */
  readonly isResuming: IsResuming
  /** Our server asked for silence until then, in milliseconds since 1970. */
  readonly getRetryAt: () => number
  /** Reads the phone when the app starts. Sends nothing. */
  readonly start: () => Promise<void>
}

/** One joining. `stopped` ends what it waits for: a call can last a minute. */
function createTurn() {
  let stop = () => {}
  const stopped = new Promise<typeof NO_ANSWER>((resolve) => {
    stop = () => resolve(NO_ANSWER)
  })
  return { stop, stopped }
}

type Turn = ReturnType<typeof createTurn>

export function createAccountClient(session: PhoneSession): AccountClient {
  let retryAt = 0
  let turn: Turn | null = null
  /** The end of the work of the joining and of the student before. */
  let before: Promise<unknown> = Promise.resolve()

  /** For whom the engine writes the choice to leave. */
  let leaving: { readonly signIn: string | null } | null = null

  const isUnjoined = (state = session.getState()) =>
    state.status === "signedIn" && !hasJoined(state.identity)

  async function hear<T>(
    asked: Promise<NetworkAnswer<T>>,
  ): Promise<NetworkAnswer<T>> {
    const answer = await asked
    if (answer.status === "error" && answer.retryAfter !== null)
      retryAt = Date.now() + answer.retryAfter * 1000
    return answer
  }

  const heard = <T>(asked: Promise<NetworkAnswer<T>>) =>
    turn ? Promise.race([hear(asked), turn.stopped]) : hear(asked)

  const calls = createSyncNetwork({
    withAccessToken: session.withAccessToken,
    isOnline: () => onlineManager.isOnline(),
  })
  const network: SyncNetwork = {
    sync: (request) =>
      // A sync of the student before may still run when the next one signs in.
      (isUnjoined() && engine.getState().status !== "joining") ||
      !hasTaskPositions()
        ? Promise.resolve(NO_ANSWER)
        : heard(calls.sync(request)),
    readAccount: () => heard(calls.readAccount()),
    startAccount: (request) => heard(calls.startAccount(request)),
    matchCalendars: (request) => heard(calls.matchCalendars(request)),
  }

  const storage: SyncStorage = {
    ...syncStorage,
    apply: async (...asked) => {
      if (!session.isSaving()) {
        // The engine decides again after a sign-in. This was not asked by that student.
        if (
          leaving &&
          leaving.signIn !== session.getSignIn() &&
          asked[0].some(isLeaving)
        )
          throw new Error("Somebody else has signed in")
        const result = await syncStorage.apply(...asked)
        const [operations] = asked
        // The copy can be older than the positions. Checked before any screen reads it.
        if (
          result === "applied" &&
          operations.some((operation) => operation.do === "putBack")
        )
          saveTaskPositionsAtStart()
        return result
      }
      await session.whenSaved()
      // The engine decides again, for the student who is there now.
      return "stale"
    },
  }

  const engine = createSyncClient({
    storage,
    network,
    platform: { now: Date.now, newId: randomUUID, random: Math.random },
    server: getApiBaseUrl(),
    whenDeleted: "keepData",
    format: PHONE_SYNC_FORMAT,
    compare,
  })

  const getState = (): SyncState => (isUnjoined() ? JOINING : engine.getState())

  function stopTurn(): void {
    turn?.stop()
    turn = null
  }

  /** The next joining also waits for `work`. A full phone can refuse it. */
  function waitFor(work: Promise<unknown>): void {
    const ended = work.catch((error: unknown) =>
      recordUnknownError(error, "account/session-left"),
    )
    before = Promise.all([before, ended])
  }

  let seen = session.getState()
  session.subscribe(() => {
    const last = seen
    seen = session.getState()
    const isUndone = isUnjoined(last) && seen.status !== "signedIn"
    if (!isUnjoined(seen) && !isUndone) return
    // Somebody signed in, or a sign-in was undone: what the engine has is not theirs.
    stopTurn()
    waitFor(engine.sessionEnded())
  })

  /** The session forgets the person once it has joined: its token says it. */
  async function readPerson(): Promise<string | null> {
    const answer = await session.getAccessToken()
    if (answer.status !== "token") return null
    const { iss, sub } = readClaims(answer.token) ?? {}
    return typeof iss === "string" && typeof sub === "string"
      ? getPerson(iss, sub)
      : null
  }

  /** One joining at a time, for the student who is signed in when it is asked. */
  function join(ask: (own: Turn) => Promise<JoinStep>): Promise<JoinStep> {
    const student = session.getState()
    stopTurn()
    const own = createTurn()
    turn = own
    const run = async (): Promise<JoinStep> => {
      if (turn !== own) return STOPPED
      if (!hasTaskPositions()) return NO_POSITIONS
      const answer = await ask(own)
      if (answer.step !== "done") return answer
      await session.whenSaved()
      if (session.getState() === student) session.markJoined(student)
      // Too late for this student: the data says who may go on.
      else await engine.sessionEnded()
      return answer
    }
    const joined = before.then(run).finally(() => {
      if (turn === own) turn = null
    })
    before = joined.catch(() => undefined)
    return joined
  }

  async function leave<T>(ask: () => Promise<T>): Promise<T> {
    const own = { signIn: session.getSignIn() }
    leaving = own
    try {
      return await ask()
    } finally {
      if (leaving === own) leaving = null
    }
  }

  const beginJoin = (identity: SignInIdentity): Promise<JoinStep> =>
    join(async (own) => {
      if (!hasJoined(identity)) return engine.beginJoin(identity)
      const person = await Promise.race([readPerson(), own.stopped])
      if (turn !== own) return STOPPED
      if (typeof person === "string")
        return engine.beginJoin({ ...identity, person })
      const reason = onlineManager.isOnline() ? "unavailable" : "offline"
      return { step: "failed", reason }
    })

  return {
    client: {
      ...engine,
      getState,
      subscribe: (listener) => {
        let seen = getState()
        const follow = () => {
          const before = seen
          seen = getState()
          if (seen !== before) listener()
        }
        const stops = [engine.subscribe(follow), session.subscribe(follow)]
        return () => stops.forEach((stop) => stop())
      },
      syncNow: () =>
        isUnjoined()
          ? Promise.resolve({ state: JOINING, retryAfterMs: null })
          : engine.syncNow(),
      signOut: (...choice) => leave(() => engine.signOut(...choice)),
      putBack: (revision) => leave(() => engine.putBack(revision)),
      beginJoin,
      answerJoin: (choice) => join(() => engine.answerJoin(choice)),
      cancelJoin: () => {
        stopTurn()
        return engine.cancelJoin()
      },
    },
    isResuming: async ({ person }) => {
      await before
      if (engine.getState().status !== "sessionEnded") return false
      return (await syncStorage.read([])).memory?.person === person
    },
    getRetryAt: () => retryAt,
    start: async () => {
      await Promise.all([engine.start(), session.start()])
      const state = session.getState()
      // The phone was cut while somebody signed in over this account.
      if (
        state.status === "signedOut" &&
        NEEDS_SESSION.includes(engine.getState().status)
      )
        await engine.sessionEnded()
      // Or just after the write that ended the joining: there is nothing left to do.
      if (state.status !== "signedIn" || hasJoined(state.identity)) return
      const { memory } = await syncStorage.read([])
      if (
        memory?.status === "on" &&
        memory.stopped?.reason !== "sessionEnded" &&
        memory.person === state.identity.person
      )
        session.markJoined(state)
    },
  }
}
