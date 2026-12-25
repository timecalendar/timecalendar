import type {
  RefusedItem,
  SignOutList,
  SignOutStep,
  SyncClient,
} from "@timecalendar/client-core/sync"

import { recordUnknownError } from "@/firebase"

import { createFlow, type Flow } from "./flow"
import { leaveData, removeData } from "./leaving"
import { countLeft, leaveAsShown } from "./left"
import { openQuestion } from "./question"
import { createWaiting, type SheetExits } from "./waiting"

/** "putBack" is the copy set aside, which takes the place of what the phone shows. */
export type SignOutChoice = "keep" | "remove" | "putBack"

export type SignOutState =
  | { readonly step: "choose"; readonly hasFailed: boolean }
  /** What waits is sent first. Closing the sheet still cancels everything. */
  | { readonly step: "sending" }
  /** Something is not in the account. Nothing was erased. */
  | {
      readonly step: "warn"
      readonly choice: SignOutChoice
      readonly list: SignOutList
    }
  | {
      readonly step: "refused"
      readonly choice: SignOutChoice
      readonly list: SignOutList
      readonly items: readonly RefusedItem[]
    }
  /** Too late to cancel. */
  | { readonly step: "leaving" }
  | { readonly step: "done" }
  /** Somebody else signed in: nothing was done, and the sheet closes. */
  | { readonly step: "over" }

export type SignOut = Pick<Flow<SignOutState>, "getState" | "subscribe"> & {
  /** Also [Try again]: it sends once more, and goes on when nothing is left. */
  readonly choose: (choice: SignOutChoice) => void
  /** The student read the list, and goes on without it. */
  readonly goOn: () => void
  readonly viewRefused: () => void
  readonly closeRefused: () => void
  readonly exits: SheetExits
  readonly isTooLate: () => boolean
  /** Whether the sheet is still about who is here, and the copy that it names. */
  readonly isStill: () => boolean
}

export function createSignOut(client: SyncClient): SignOut {
  const flow = createFlow<SignOutState>({ step: "choose", hasFailed: false })
  const waiting = createWaiting()
  const question = openQuestion(client)

  const show = (next: SignOutState) =>
    flow.show(question.isStill() ? next : { step: "over" })

  const fail = (error: unknown) => {
    recordUnknownError(error, "account/sign-out")
    show({ step: "choose", hasFailed: true })
  }

  const ask = (
    choice: SignOutChoice,
    revision: SignOutList["revision"],
  ): Promise<SignOutStep> => {
    if (choice === "keep") return leaveData(() => client.signOut("keep"))
    if (choice === "remove")
      return removeData(() => client.signOut("remove", revision))
    return leaveData(() => client.putBack(revision))
  }

  async function goOn(choice: SignOutChoice, list: SignOutList) {
    flow.show({ step: "leaving" })
    try {
      const answer = await leaveAsShown(choice, list, (revision) =>
        question.ifStill(() => ask(choice, revision)),
      )
      if (answer?.step === "ask")
        show({ step: "warn", choice, list: answer.list })
      else flow.show({ step: answer ? "done" : "over" })
    } catch (error) {
      fail(error)
    }
  }

  async function choose(choice: SignOutChoice) {
    const isWanted = waiting.begin()
    flow.show({ step: "sending" })
    try {
      const list = await client.prepareSignOut()
      if (!(await isWanted())) return
      if (countLeft(choice, list) > 0) show({ step: "warn", choice, list })
      else await goOn(choice, list)
    } catch (error) {
      if (await isWanted()) fail(error)
    }
  }

  async function viewRefused(choice: SignOutChoice, list: SignOutList) {
    const isWanted = waiting.begin()
    try {
      const items = await client.listRefused()
      if ((await isWanted()) && flow.getState().step === "warn")
        flow.show({ step: "refused", choice, list, items })
    } catch (error) {
      if ((await isWanted()) && flow.getState().step === "warn") fail(error)
    }
  }

  return {
    getState: flow.getState,
    subscribe: flow.subscribe,
    exits: waiting,
    isTooLate: () => ["leaving", "done", "over"].includes(flow.getState().step),
    isStill: question.isStill,
    choose: (choice) => {
      if (waiting.isStopped()) return
      const { step } = flow.getState()
      if (step === "choose" || step === "warn") void choose(choice)
    },
    goOn: () => {
      const state = flow.getState()
      if (state.step === "warn" && !waiting.isStopped())
        void goOn(state.choice, state.list)
    },
    viewRefused: () => {
      const state = flow.getState()
      if (state.step === "warn") void viewRefused(state.choice, state.list)
    },
    closeRefused: () => {
      const state = flow.getState()
      if (state.step === "refused")
        flow.show({ step: "warn", choice: state.choice, list: state.list })
    },
  }
}
