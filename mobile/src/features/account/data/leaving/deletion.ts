import type {
  NetworkAnswer,
  SignInIdentity,
  SyncClient,
} from "@timecalendar/client-core/sync"

import { recordUnknownError } from "@/firebase"

import type { AccountServer } from "./account-server"
import { createFlow, type Flow } from "./flow"
import { closeAccountDeleted, getAccountHere, leaveData } from "./leaving"
import { endPhoneSession, whenNobodySignsIn } from "./phone-session"
import { openQuestion } from "./question"
import { createWaiting, type SheetExits } from "./waiting"

/** Each one has its sentence. Three of them say that the account still exists. */
export type DeletionProblem =
  /** The answer was lost, or it is about the account of somebody else. */
  | "unsure"
  /** A restore of our server erased the account: there is nothing to delete. */
  | "notStarted"
  | "failed"
  /** The session has ended, maybe during the request: trying again cannot help. */
  | "signInFirst"
  | "appleRefused"
  /** Apple confirmed for somebody else, as on a shared tablet. */
  | "otherPerson"

/** What these say of the account is no longer known once an answer was lost. */
const SAY_IT_EXISTS: readonly DeletionProblem[] = [
  "failed",
  "appleRefused",
  "otherPerson",
]

type Asking = {
  readonly step: "confirm" | "apple"
  readonly problem: DeletionProblem | null
}

export type DeletionState =
  | Asking
  /** The page of Apple is open. Closing the sheet still cancels everything. */
  | { readonly step: "askingApple" }
  | { readonly step: "deleting" }
  /** Apple still lists the app: the student is told how to remove it. */
  | { readonly step: "done"; readonly needsAppleSteps: boolean }
  /** Somebody else signed in: nothing more is done, and the sheet closes. */
  | { readonly step: "over" }

export type Deletion = Pick<Flow<DeletionState>, "getState" | "subscribe"> & {
  readonly confirm: () => void
  readonly continueWithApple: () => void
  readonly skipApple: () => void
  readonly exits: SheetExits
  readonly isTooLate: () => boolean
  /** Whether the sheet closes by itself: it is about a student who is not here now. */
  readonly isOver: () => boolean
  /** The sheet is gone. */
  readonly leave: () => void
}

export function toProblem(
  answer: Exclude<NetworkAnswer<unknown>, { status: "ok" }>,
): Exclude<DeletionProblem, "appleRefused"> {
  if (answer.status === "none") return "unsure"
  switch (answer.code) {
    case "UNAUTHENTICATED":
      return "signInFirst"
    case "OTHER_PERSON":
      return "otherPerson"
    case "OTHER_ACCOUNT":
      return "unsure"
    case "ACCOUNT_NOT_STARTED":
      return "notStarted"
    default:
      return "failed"
  }
}

/** The phone cannot say which account: our server was not asked. */
const UNNAMED = { status: "none", isOffline: false } as const

/** The next change of the state, which ends a joining. */
const whenChanged = (client: SyncClient) =>
  new Promise<void>((resolve) => {
    const stop = client.subscribe(() => {
      stop()
      resolve()
    })
  })

export function createDeletion({
  client,
  server,
  method,
}: {
  client: SyncClient
  server: AccountServer
  method: SignInIdentity["method"] | null
}): Deletion {
  const flow = createFlow<DeletionState>({ step: "confirm", problem: null })
  const usesApple = method === "apple"
  const waiting = createWaiting()
  const question = openQuestion()

  /** A request may have deleted the account, and nobody told this sheet. */
  let isAnswerLost = false

  const askAgain = (problem: DeletionProblem) =>
    flow.show({
      step: usesApple ? "apple" : "confirm",
      problem:
        isAnswerLost && SAY_IT_EXISTS.includes(problem) ? "unsure" : problem,
    })

  /**
   * `account` is gone. The data here is marked when it is of that account, whoever is
   * signed in, and stays as it is when somebody else has joined: false then. Whatever
   * fails here, the student is told that the account is deleted.
   */
  async function forgetAccount(account: string): Promise<boolean> {
    await whenNobodySignsIn()
    // The question of a newcomer goes on: its end says whose data this is. After a kill
    // meanwhile, a session that ended asks our server again (`explainEnding`).
    if (client.getState().status === "joining") {
      await whenChanged(client)
      return forgetAccount(account)
    }
    if (getAccountHere()?.account !== account) return false
    try {
      await leaveData(async () => {
        await client.accountDeleted()
        return { step: "done" }
      })
    } catch (error) {
      // The next sync is told that the account is closed, and does it.
      recordUnknownError(error, "account/deleted")
    }
    return true
  }

  async function deleteAccount(
    appleConfirmation: string | null,
    endConfirmation?: () => void,
  ) {
    flow.show({ step: "deleting" })
    try {
      let account = ""
      const answer = await question
        .ifStillWithLateAnswer(async () => {
          const here = getAccountHere()
          if (here?.status !== "on" || !here.account) return UNNAMED
          account = here.account
          return server.deleteAccount({ account, appleConfirmation })
        })
        // A function in every case: the engine of the phone calls it without a look.
        .finally(() => endConfirmation?.())
      await whenNobodySignsIn()
      const isOver = answer === null || question.hasNewcomer()
      // At once: the question of a newcomer can stay open for long.
      if (isOver) flow.show({ step: "over" })
      if (answer === null) return
      const isGone =
        answer.status === "ok" ||
        // A first request arrived, and its answer was lost.
        (answer.status === "error" && answer.code === "ACCOUNT_DELETED")
      if (!isGone) {
        const problem = toProblem(answer)
        const isLost = answer.status === "none" || problem === "signInFirst"
        if (isLost && account !== "") isAnswerLost = true
        if (!isOver) askAgain(problem)
        return
      }
      const isItsData = await forgetAccount(account)
      if (isOver || !isItsData) {
        flow.show({ step: "over" })
        return
      }
      flow.show({
        step: "done",
        needsAppleSteps:
          usesApple &&
          !(answer.status === "ok" && answer.answer.apple === "withdrawn"),
      })
    } catch (error) {
      recordUnknownError(error, "account/delete")
      isAnswerLost = true
      askAgain("unsure")
    }
  }

  async function continueWithApple() {
    const isWanted = waiting.begin()
    flow.show({ step: "askingApple" })
    const confirmation = await server
      .confirmWithApple()
      .catch((error: unknown) => {
        recordUnknownError(error, "account/confirm-with-apple")
        return { status: "failed" } as const
      })
    if (!(await isWanted())) {
      if (confirmation.status === "confirmed") confirmation.end()
      return
    }
    if (confirmation.status === "confirmed") {
      await deleteAccount(confirmation.token, confirmation.end)
      return
    }
    askAgain(
      confirmation.status === "refused" ? "appleRefused" : confirmation.status,
    )
  }

  return {
    getState: flow.getState,
    subscribe: flow.subscribe,
    exits: waiting,
    isTooLate: () => ["deleting", "over"].includes(flow.getState().step),
    isOver: () => {
      const { step } = flow.getState()
      if (step === "over" || step === "deleting") return step === "over"
      return step === "done" ? question.hasNewcomer() : !question.isStill()
    },
    confirm: () => {
      if (waiting.isStopped() || flow.getState().step !== "confirm") return
      if (usesApple) flow.show({ step: "apple", problem: null })
      else void deleteAccount(null)
    },
    continueWithApple: () => {
      if (waiting.isStopped() || flow.getState().step !== "apple") return
      void continueWithApple()
    },
    skipApple: () => {
      if (waiting.isStopped() || flow.getState().step !== "apple") return
      void deleteAccount(null)
    },
    leave: () => {
      // The sheet has said it: "This account was deleted" is for the other devices.
      // Refused while the data is being removed, and nothing is left to say then.
      if (flow.getState().step === "done")
        void closeAccountDeleted(client).catch(() => undefined)
    },
  }
}

/**
 * The account was deleted from another device, today or months ago: this phone is
 * signed out and keeps its data. The screen says why.
 */
export function watchDeletedAccount(client: SyncClient): () => void {
  let isEnded = false
  const check = () => {
    const isDeleted = client.getState().status === "accountDeleted"
    if (isDeleted && !isEnded)
      endPhoneSession().catch((error: unknown) =>
        recordUnknownError(error, "account/deleted-elsewhere"),
      )
    isEnded = isDeleted
  }
  check()
  return client.subscribe(check)
}
