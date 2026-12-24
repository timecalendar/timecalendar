import type { SignOutList, SignOutStep } from "@timecalendar/client-core/sync"
import { useEffect, useEffectEvent, useState } from "react"
import { useAccount } from "../data/accountContext"
import { useAction } from "./useAction"

/** The steps of signing out, once its dialog is open. */
export function useSignOut() {
  const { client, session } = useAccount()
  const { isRunning, run } = useAction()
  const [list, setList] = useState<SignOutList | null>(null)
  const [askedAgain, setAskedAgain] = useState(0)

  const read = () =>
    void run(async () => setList(await client.prepareSignOut()))
  const readFirst = useEffectEvent(read)
  useEffect(() => readFirst(), [])

  const leave = (erase: (shown: SignOutList) => Promise<SignOutStep>) => () => {
    if (!list) return
    void run(async () => {
      const answer = await erase(list)
      if (answer.step === "ask") {
        setList(answer.list)
        setAskedAgain((times) => times + 1)
        return
      }
      await session.end()
    })
  }

  return {
    /** Null until what waits was sent, or could not be. */
    list,
    /** How many times the number changed after a confirmation. */
    askedAgain,
    isRunning,
    read,
    remove: leave(({ revision }) => client.signOut("remove", revision)),
    putBack: leave(({ revision }) => client.putBack(revision)),
  }
}
