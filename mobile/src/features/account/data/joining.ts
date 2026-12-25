import type {
  Contents,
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

import { hasJoined } from "./session/identity"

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
      /** The sheet was closed, and values differ: the account screen tells it. */
      readonly isAfterClose: boolean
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
   * that ended since, unless somebody signed in again: theirs takes its place.
   */
  readonly begin: (identity: SignInIdentity | null) => void
  /**
   * Goes on without the sheet with a joining that did not end: the app was killed, or it
   * failed. A question waits on the account screen, and an earlier answer is not used.
   */
  readonly resume: (identity: SignInIdentity) => void
  /** From the sheet, or from the account screen, which opens it. */
  readonly retry: () => void
  readonly answer: (choice: "add" | "doNotAdd") => void
  /**
   * [Cancel]. False when it comes too late: the student sees how it ended. The button
   * stays on the screen while a download is written, and a touch then waits. Also false
   * while another sign-in is being kept.
   */
  readonly cancel: () => boolean
  /** The sheet or the message closes. Before the answer, this is [Cancel]. */
  readonly leave: () => void
}

const IDLE: JoiningState = { step: "idle" }

/** Nothing has changed yet, here or in the account. */
export const isBeforeAnswer = ({ step }: JoiningState) =>
  step === "idle" || step === "reading" || step === "ask"

/** States in which the sheet opens after a sign-in, not to look at a joining. */
const WITHOUT_ACCOUNT: readonly SyncStatus[] = [
  "joining",
  "signedOut",
  "accountDeleted",
  "sessionEnded",
  "notStarted",
]

/** Counted, never read in a text: a calendar can be without a name. */
export const isEmpty = (contents: Contents) =>
  contents.calendars.length === 0 &&
  contents.personalEvents +
    contents.tasks +
    contents.subjects +
    contents.classMarks ===
    0

/** [Add] would add nothing: it only gives up values that no copy will hold. */
export const hasOnlyOtherValues = ({ added, notKept }: JoiningSheet) =>
  notKept.length > 0 && isEmpty(added)

export type IsResuming = (identity: SignInIdentity) => Promise<boolean>

/**
 * `readResuming`: whether the data here is that of this student, whose session had ended.
 * Asked before the joining starts, which changes the answer.
 *
 * `isSigningIn`: whether the next sign-in is being kept. The end of that one decides about
 * this joining, which may be written already: closing it changes nothing meanwhile.
 */
export function createJoining(
  client: SyncClient,
  readResuming: IsResuming = () =>
    Promise.resolve(client.getState().status === "sessionEnded"),
  isSigningIn: () => boolean = () => false,
): Joining {
  let state = IDLE
  let identity: SignInIdentity | null = null
  let resuming = Promise.resolve(false)
  let isOpen = false
  let turn = 0
  /** The account was left since the last answer was asked for. */
  let isLeft = false
  const listeners = new Set<() => void>()

  const show = (next: JoiningState) => {
    state = next
    for (const listener of listeners) listener()
  }

  // The end of a joining has values of the student and of their account. It goes with the
  // sign-in, or with the data it was made from: nobody else may read it.
  client.subscribe(() => {
    const { status } = client.getState()
    isLeft = status !== "joining" && WITHOUT_ACCOUNT.includes(status)
    if (state.step === "done" && WITHOUT_ACCOUNT.includes(status)) forget()
  })

  function forget(): void {
    identity = null
    resuming = Promise.resolve(false)
    show(IDLE)
  }

  /** Somebody signed in during the joining of the student before. */
  const isReplaced = (person: SignInIdentity) =>
    (state.step === "reading" ||
      state.step === "ask" ||
      state.step === "answering") &&
    person !== identity &&
    !hasJoined(person)

  const isStale = (person: SignInIdentity) =>
    (state.step === "failed" || state.step === "done") &&
    person !== identity &&
    WITHOUT_ACCOUNT.includes(client.getState().status)

  const isHeld = () =>
    (state.step === "reading" ||
      state.step === "ask" ||
      state.step === "failed") &&
    isSigningIn()

  function toState(
    answer: JoinStep,
    person: SignInIdentity,
    isResuming: boolean,
  ): JoiningState {
    if (answer.step === "ask") return { ...answer, identity: person }
    if (answer.step === "failed") return { ...answer, isAfterClose: !isOpen }
    const { contents, differences } = answer.result
    const isSilent = isResuming || isEmpty(contents)
    const isUnread = !isOpen && !isSilent && differences.length > 0
    return { ...answer, isSilent, isAfterClose: isUnread }
  }

  async function run(
    person: SignInIdentity,
    ask: () => Promise<JoinStep>,
  ): Promise<void> {
    turn += 1
    const own = turn
    isLeft = false
    let answer: JoinStep
    try {
      answer = await ask()
    } catch (error) {
      recordUnknownError(error, "account/joining")
      answer = { step: "failed", reason: "unavailable" }
    }
    const isResuming = await resuming
    if (own !== turn) return
    // An answer that is applied can end after its student has left.
    const isOver = isLeft || client.getState().status === "joining"
    if (answer.step === "done" && isOver) return forget()
    if (answer.step === "ask") resuming = Promise.resolve(false)
    show(toState(answer, person, isResuming))
  }

  function start(): void {
    const person = identity
    if (!person) return
    if (isLegacyMigrationPending()) {
      show({ step: "failed", reason: "importPending", isAfterClose: !isOpen })
      return
    }
    show({ step: "reading" })
    void run(person, () => client.beginJoin(person))
  }

  function startFor(person: SignInIdentity): void {
    identity = person
    // An answer about the student before says nothing here.
    turn += 1
    // Without an answer, the student is told how it ended.
    resuming = readResuming(person).catch((error: unknown) => {
      recordUnknownError(error, "account/joining-resume")
      return false
    })
    start()
  }

  function leave(): void {
    isOpen = false
    if (isHeld()) {
      if (state.step === "failed") show({ ...state, isAfterClose: true })
      return
    }
    const { step } = state
    if (step === "idle" || step === "answering") return
    turn += 1
    show(IDLE)
    if (step !== "reading" && step !== "ask") return
    // A full phone can refuse even this. The next sign-in erases what is left.
    client.cancelJoin().catch((error: unknown) => {
      recordUnknownError(error, "account/joining-cancel")
    })
  }

  return {
    getState: () => state,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    begin: (person) => {
      isOpen = true
      if (state.step === "done" && state.isAfterClose)
        show({ ...state, isAfterClose: false })
      if (!person) return
      if (state.step === "idle" || isStale(person) || isReplaced(person))
        startFor(person)
    },
    resume: (person) => {
      const canResume =
        state.step === "idle" ||
        isReplaced(person) ||
        (state.step === "failed" && state.reason !== "otherAccount")
      if (!isOpen && canResume) startFor(person)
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
    cancel: () => {
      if (state.step === "done") show({ ...state, isSilent: false })
      if (!isBeforeAnswer(state) || isHeld()) return false
      leave()
      return true
    },
    leave,
  }
}

const joinings = new WeakMap<SyncClient, Joining>()

/**
 * One joining for each client, outside the sheet: it goes on when the sheet is
 * closed, and the list of differences is another page.
 */
export function getJoining(
  client: SyncClient,
  readResuming?: IsResuming,
  isSigningIn?: () => boolean,
): Joining {
  const present = joinings.get(client)
  if (present) return present
  const joining = createJoining(client, readResuming, isSigningIn)
  joinings.set(client, joining)
  return joining
}

export function useJoiningState(joining: Joining): JoiningState {
  return useSyncExternalStore(joining.subscribe, joining.getState)
}
