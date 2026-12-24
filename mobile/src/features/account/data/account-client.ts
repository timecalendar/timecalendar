import { onlineManager } from "@tanstack/react-query"
import {
  getPerson,
  type JoinStep,
  type NetworkAnswer,
  type SignInIdentity,
  type SyncClient,
  type SyncNetwork,
  type SyncState,
  type SyncStatus,
} from "@timecalendar/client-core/sync"
import { compare } from "@timecalendar/client-core/sync/comparison"
import { createSyncClient } from "@timecalendar/client-core/sync/engine"
import { randomUUID } from "expo-crypto"

import { getApiBaseUrl } from "@/api/config"
import { syncStorage } from "@/db"
import { createSyncNetwork } from "@/features/sync/data/network"

import type { IsResuming } from "./joining"
import type { PhoneSession, SessionState } from "./session"
import { readClaims } from "./session/id-token"
import { hasJoined } from "./session/identity"

// The sync engine of this phone, held by its session. The engine works on the data that
// is here, whoever is signed in, and this file makes sure that it is the same student.
// Between a sign-in and the end of its joining, the engine may only join.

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

export function createAccountClient(session: PhoneSession): AccountClient {
  let retryAt = 0

  const isUnjoined = () => {
    const state = session.getState()
    return state.status === "signedIn" && !hasJoined(state.identity)
  }

  async function heard<T>(
    asked: Promise<NetworkAnswer<T>>,
  ): Promise<NetworkAnswer<T>> {
    const answer = await asked
    if (answer.status === "error" && answer.retryAfter !== null)
      retryAt = Date.now() + answer.retryAfter * 1000
    return answer
  }

  const calls = createSyncNetwork({
    withAccessToken: session.withAccessToken,
    isOnline: () => onlineManager.isOnline(),
  })
  const network: SyncNetwork = {
    sync: (request) =>
      // A sync of the student before may still run when the next one signs in.
      isUnjoined() && engine.getState().status !== "joining"
        ? Promise.resolve({ status: "none", isOffline: false })
        : heard(calls.sync(request)),
    readAccount: () => heard(calls.readAccount()),
    startAccount: (request) => heard(calls.startAccount(request)),
    matchCalendars: (request) => heard(calls.matchCalendars(request)),
  }

  const engine = createSyncClient({
    storage: syncStorage,
    network,
    platform: { now: Date.now, newId: randomUUID, random: Math.random },
    server: getApiBaseUrl(),
    whenDeleted: "keepData",
    compare,
  })

  const getState = (): SyncState => (isUnjoined() ? JOINING : engine.getState())

  /** The session forgets the person once it has joined: its token says it. */
  async function readPerson(): Promise<string | null> {
    const answer = await session.getAccessToken()
    if (answer.status !== "token") return null
    const { iss, sub } = readClaims(answer.token) ?? {}
    return typeof iss === "string" && typeof sub === "string"
      ? getPerson(iss, sub)
      : null
  }

  async function join(
    student: SessionState,
    joined: Promise<JoinStep>,
  ): Promise<JoinStep> {
    const answer = await joined
    if (answer.step !== "done") return answer
    if (session.getState() === student) session.markJoined()
    // The session ended during the last write: the data says who may go on.
    else await engine.sessionEnded()
    return answer
  }

  async function beginJoin(identity: SignInIdentity): Promise<JoinStep> {
    const student = session.getState()
    if (!hasJoined(identity)) return join(student, engine.beginJoin(identity))
    const person = await readPerson()
    if (person !== null && session.getState() === student)
      return join(student, engine.beginJoin({ ...identity, person }))
    const reason = onlineManager.isOnline() ? "unavailable" : "offline"
    return { step: "failed", reason }
  }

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
      beginJoin,
      answerJoin: (choice) =>
        join(session.getState(), engine.answerJoin(choice)),
    },
    isResuming: async ({ person }) => {
      if (engine.getState().status !== "sessionEnded") return false
      return (await syncStorage.read([])).memory?.person === person
    },
    getRetryAt: () => retryAt,
    start: async () => {
      await Promise.all([engine.start(), session.start()])
      // The phone was cut while somebody signed in over this account.
      if (
        session.getState().status === "signedOut" &&
        NEEDS_SESSION.includes(engine.getState().status)
      )
        await engine.sessionEnded()
    },
  }
}
