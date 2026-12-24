import type { SignOutList, SignOutStep } from "@timecalendar/client-core/sync"
import { useEffect, useEffectEvent, useState } from "react"
import { useAccount } from "../data/accountContext"
import { useAction } from "./useAction"

/**
 * For a dialog whose button loses what is not in the account: sends what waits,
 * then gives the list of the rest. The button only acts on the list that was
 * shown: when an edit was made meanwhile, it shows the new one and asks again.
 */
export function useLosing() {
  const { client, isCurrent } = useAccount()
  const { isRunning, run } = useAction()
  const [list, setList] = useState<SignOutList | null>(null)
  const [askedAgain, setAskedAgain] = useState(0)

  const read = () =>
    void run(async () => setList(await client.prepareSignOut()))
  const readFirst = useEffectEvent(read)
  useEffect(() => readFirst(), [])

  return {
    /** Null until what waits was sent, or could not be. */
    list,
    /** How many times the list changed after a confirmation. */
    askedAgain,
    isRunning,
    read,
    confirm:
      (
        lose: (shown: SignOutList) => Promise<SignOutStep>,
        finish: () => void | Promise<void>,
      ) =>
      () => {
        if (!list) return
        void run(async () => {
          const answer = await lose(list)
          if (answer.step === "ask") {
            setList(answer.list)
            setAskedAgain((times) => times + 1)
            return
          }
          if (isCurrent()) await finish()
        })
      },
  }
}

export type Losing = ReturnType<typeof useLosing>
