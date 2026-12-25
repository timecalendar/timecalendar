import type {
  NetworkAnswer,
  SignInIdentity,
  SyncClient,
} from "@timecalendar/client-core/sync"

import { recordUnknownError } from "@/firebase"

import type { AccountServer } from "./account-server"
import { createFlow, type Flow } from "./flow"
import { leaveData } from "./leaving"
import { endPhoneSession } from "./phone-session"
import { createWaiting, type SheetExits } from "./waiting"

/** Each one has its sentence. The account still exists, except after the first two. */
export type DeletionProblem =
  /** The answer was lost, or it is about the account of somebody else. */
  | "unsure"
  /** A restore of our server erased the account: there is nothing to delete. */
  | "notStarted"
  | "failed"
  /** The session has ended: trying again cannot help. */
  | "signInFirst"
  | "appleRefused"
  /** Apple confirmed for somebody else, as on a shared tablet. */
  | "otherPerson"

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

export type Deletion = Pick<Flow<DeletionState>, "getState" | "subscribe"> & {
  readonly confirm: () => void
  readonly continueWithApple: () => void
  readonly skipApple: () => void
  readonly exits: SheetExits
  readonly isTooLate: () => boolean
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

  const askAgain = (problem: DeletionProblem) =>
    flow.show({ step: usesApple ? "apple" : "confirm", problem })

  /** The account is gone. Whatever fails here, the student is told so. */
  async function forgetAccount() {
    try {
      await leaveData(async () => {
        await client.accountDeleted()
        return { step: "done" }
      })
    } catch (error) {
      // The next sync is told that the account is closed, and does it.
      recordUnknownError(error, "account/deleted")
    }
  }

  async function deleteAccount(
    appleConfirmation: string | null,
    endConfirmation?: () => void,
  ) {
    flow.show({ step: "deleting" })
    try {
      const answer = await server
        .deleteAccount({ appleConfirmation })
        // A function in every case: the engine of the phone calls it without a look.
        .finally(() => endConfirmation?.())
      const isGone =
        answer.status === "ok" ||
        // A first request arrived, and its answer was lost.
        (answer.status === "error" && answer.code === "ACCOUNT_DELETED")
      if (!isGone) {
        askAgain(toProblem(answer))
        return
      }
      await forgetAccount()
      flow.show({
        step: "done",
        needsAppleSteps:
          usesApple &&
          !(answer.status === "ok" && answer.answer.apple === "withdrawn"),
      })
    } catch (error) {
      recordUnknownError(error, "account/delete")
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
    isTooLate: () => flow.getState().step === "deleting",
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
        void client.closeAccountDeleted().catch(() => undefined)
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
