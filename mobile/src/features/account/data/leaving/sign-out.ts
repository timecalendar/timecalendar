import type {
  RefusedItem,
  SignOutList,
  SignOutStep,
  SyncClient,
} from "@timecalendar/client-core/sync"

import { recordUnknownError } from "@/firebase"

import { createFlow, type Flow } from "./flow"
import { leaveData, removeData } from "./leaving"
import { countLeft, hasUnshown } from "./left"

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

export type SignOut = Pick<Flow<SignOutState>, "getState" | "subscribe"> & {
  /** Also [Try again]: it sends once more, and goes on when nothing is left. */
  readonly choose: (choice: SignOutChoice) => void
  /** The student read the list, and goes on without it. */
  readonly goOn: () => void
  readonly viewRefused: () => void
  readonly closeRefused: () => void
  /** The sheet closes. */
  readonly leave: () => void
}

export function createSignOut(client: SyncClient): SignOut {
  const flow = createFlow<SignOutState>({ step: "choose", hasFailed: false })
  let turn = 0

  const fail = (error: unknown) => {
    recordUnknownError(error, "account/sign-out")
    flow.show({ step: "choose", hasFailed: true })
  }

  const ask = (
    choice: SignOutChoice,
    { revision }: SignOutList,
  ): Promise<SignOutStep> => {
    if (choice === "keep") return leaveData(() => client.signOut("keep"))
    if (choice === "remove")
      return removeData(() => client.signOut("remove", revision))
    return leaveData(() => client.putBack(revision))
  }

  async function goOn(choice: SignOutChoice, list: SignOutList) {
    flow.show({ step: "leaving" })
    try {
      const answer = await ask(choice, list)
      if (answer.step === "done") flow.show({ step: "done" })
      // Something was written since the list was read. The student is asked again
      // only about an item that they were not told of.
      else if (hasUnshown(answer.list, list))
        flow.show({ step: "warn", choice, list: answer.list })
      else await goOn(choice, answer.list)
    } catch (error) {
      fail(error)
    }
  }

  async function choose(choice: SignOutChoice) {
    turn += 1
    const own = turn
    flow.show({ step: "sending" })
    try {
      const list = await client.prepareSignOut()
      if (own !== turn) return
      if (countLeft(choice, list) > 0) flow.show({ step: "warn", choice, list })
      else await goOn(choice, list)
    } catch (error) {
      if (own === turn) fail(error)
    }
  }

  async function viewRefused(choice: SignOutChoice, list: SignOutList) {
    const own = turn
    try {
      const items = await client.listRefused()
      if (own === turn && flow.getState().step === "warn")
        flow.show({ step: "refused", choice, list, items })
    } catch (error) {
      if (own === turn) fail(error)
    }
  }

  return {
    getState: flow.getState,
    subscribe: flow.subscribe,
    choose: (choice) => {
      const { step } = flow.getState()
      if (step === "choose" || step === "warn") void choose(choice)
    },
    goOn: () => {
      const state = flow.getState()
      if (state.step === "warn") void goOn(state.choice, state.list)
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
    leave: () => {
      turn += 1
    },
  }
}
