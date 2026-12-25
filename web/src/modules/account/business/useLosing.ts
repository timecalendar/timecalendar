import type { SignOutList } from "@timecalendar/client-core/sync"
import { useEffect, useEffectEvent, useState } from "react"
import { useAction } from "./useAction"

/** What a button would lose, `count` edits in all. */
export type Loss = {
  count: number
  /** Those of this page. */
  own: SignOutList
}

export type LossAnswer<L extends Loss> =
  | { step: "done" }
  | { step: "ask"; loss: L }

/**
 * For a dialog whose button loses what is not in the account: `read` sends what
 * waits, then gives the rest. The button only acts on what was shown: when an
 * edit was made meanwhile, it shows the new number and asks again.
 */
export function useLosing<L extends Loss>(read: () => Promise<L>) {
  const { isRunning, run } = useAction()
  const [loss, setLoss] = useState<L | null>(null)
  const [askedAgain, setAskedAgain] = useState(0)

  const [hasRetried, setHasRetried] = useState(false)

  const readFirst = useEffectEvent(
    () => void run(async () => setLoss(await read())),
  )
  useEffect(() => readFirst(), [])

  return {
    /** Null until what waits was sent, or could not be. */
    loss,
    /** How many times it changed after a confirmation. */
    askedAgain,
    isRunning,
    /** What waited was sent again, and `loss` is what is left of it. */
    hasRetried: hasRetried && !isRunning,
    retry: () =>
      void run(async () => {
        setHasRetried(false)
        setLoss(await read())
        setHasRetried(true)
      }),
    confirm:
      (
        lose: (shown: L) => Promise<LossAnswer<L>>,
        finish: () => Promise<void>,
      ) =>
      () => {
        if (!loss) return
        void run(async () => {
          setHasRetried(false)
          const answer = await lose(loss)
          if (answer.step === "done") return finish()
          setLoss(answer.loss)
          setAskedAgain((times) => times + 1)
        })
      },
  }
}
