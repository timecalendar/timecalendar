import type {
  JoiningSheet,
  JoinResult,
  JoinStep,
  SignInIdentity,
  SyncClient,
  SyncStatus,
} from "@timecalendar/client-core/sync"
import { useSyncExternalStore } from "react"

import { isLegacyMigrationPending } from "@/features/legacy-migration"
import { recordUnknownError } from "@/firebase"

export type JoiningFailure =
  | Extract<JoinStep, { step: "failed" }>["reason"]
  /** The data of the old app is still being moved. */
  | "importPending"

export type JoiningState =
  | { readonly step: "idle" }
  /** The account is read. Nothing has changed yet. */
  | { readonly step: "reading" }
  | {
      readonly step: "ask"
      readonly sheet: JoiningSheet
      /** Who signed in: the session may have been dropped meanwhile. */
      readonly identity: SignInIdentity
    }
  /** The student answered: cancelling is no longer possible. */
  | { readonly step: "answering" }
  | {
      readonly step: "done"
      readonly result: JoinResult
      /** Sync only resumed: there is nothing to tell. */
      readonly isSilent: boolean
    }
  | {
      readonly step: "failed"
      readonly reason: JoiningFailure
      /** The sheet was closed: the account screen tells it. */
      readonly isAfterClose: boolean
    }

export type Joining = {
  readonly getState: () => JoiningState
  readonly subscribe: (listener: () => void) => () => void
  /**
   * The sheet opens. It only shows a joining that is already running, or one
   * that ended since, unless somebody signed in again.
   */
  readonly begin: (identity: SignInIdentity | null) => void
  /** From the sheet, or from the account screen, which opens it. */
  readonly retry: () => void
  readonly answer: (choice: "add" | "doNotAdd") => void
  /** The sheet or the message closes. Before the answer, this is [Cancel]. */
  readonly leave: () => void
}

const IDLE: JoiningState = { step: "idle" }

/** States of an account that this phone was already using. */
const RESUMES: readonly SyncStatus[] = ["sessionEnded"]

/** States in which the sheet opens after a sign-in, not to look at a joining. */
const WITHOUT_ACCOUNT: readonly SyncStatus[] = [
  "signedOut",
  "accountDeleted",
  "sessionEnded",
  "notStarted",
]

const isEmpty = ({ contents }: JoinResult) =>
  contents.calendars.length === 0 &&
  contents.personalEvents +
    contents.tasks +
    contents.subjects +
    contents.classMarks ===
    0

export function createJoining(client: SyncClient): Joining {
  let state = IDLE
  let identity: SignInIdentity | null = null
  let isResuming = false
  let isOpen = false
  let turn = 0
  const listeners = new Set<() => void>()

  const show = (next: JoiningState) => {
    state = next
    for (const listener of listeners) listener()
  }

  const isStale = (person: SignInIdentity) =>
    (state.step === "failed" || state.step === "done") &&
    person !== identity &&
    WITHOUT_ACCOUNT.includes(client.getState().status)

  function toState(answer: JoinStep, person: SignInIdentity): JoiningState {
    if (answer.step === "ask") return { ...answer, identity: person }
    return answer.step === "done"
      ? { ...answer, isSilent: isResuming || isEmpty(answer.result) }
      : { ...answer, isAfterClose: !isOpen }
  }

  async function run(
    person: SignInIdentity,
    ask: () => Promise<JoinStep>,
  ): Promise<void> {
    turn += 1
    const own = turn
    let answer: JoinStep
    try {
      answer = await ask()
    } catch (error) {
      recordUnknownError(error, "account/joining")
      answer = { step: "failed", reason: "unavailable" }
    }
    if (own !== turn) return
    if (answer.step === "ask") isResuming = false
    show(toState(answer, person))
  }

  function start(): void {
    const person = identity
    if (!person) return
    if (isLegacyMigrationPending()) {
      show({ step: "failed", reason: "importPending", isAfterClose: false })
      return
    }
    show({ step: "reading" })
    void run(person, () => client.beginJoin(person))
  }

  return {
    getState: () => state,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    begin: (person) => {
      isOpen = true
      if (!person || (state.step !== "idle" && !isStale(person))) return
      identity = person
      isResuming = RESUMES.includes(client.getState().status)
      start()
    },
    retry: () => {
      if (state.step !== "failed") return
      isOpen = true
      start()
    },
    answer: (choice) => {
      if (state.step !== "ask") return
      const { identity: person } = state
      show({ step: "answering" })
      void run(person, () => client.answerJoin(choice))
    },
    leave: () => {
      isOpen = false
      const { step } = state
      if (step === "idle" || step === "answering") return
      turn += 1
      show(IDLE)
      if (step !== "reading" && step !== "ask") return
      // A full phone can refuse even this. The next sign-in erases what is left.
      client.cancelJoin().catch((error: unknown) => {
        recordUnknownError(error, "account/joining-cancel")
      })
    },
  }
}

const joinings = new WeakMap<SyncClient, Joining>()

/**
 * One joining for each client, outside the sheet: it goes on when the sheet is
 * closed, and the list of differences is another page.
 */
export function getJoining(client: SyncClient): Joining {
  const present = joinings.get(client)
  if (present) return present
  const joining = createJoining(client)
  joinings.set(client, joining)
  return joining
}

export function useJoiningState(joining: Joining): JoiningState {
  return useSyncExternalStore(joining.subscribe, joining.getState)
}
