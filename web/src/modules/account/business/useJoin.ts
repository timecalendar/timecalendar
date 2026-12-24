import type { JoinStep } from "@timecalendar/client-core/sync"
import { useState } from "react"
import { useAccount } from "../data/accountContext"

export type JoinView =
  | { step: "running" }
  | Exclude<JoinStep, { step: "done" }>
  | null

/**
 * Joining the data of this browser to the account, from the sign-in to its last
 * screen. The sheet can be closed while it runs: it opens again for a question.
 */
export function useJoin() {
  const { client, session, sheet } = useAccount()
  const [view, setView] = useState<JoinView>(null)

  const follow = async (joining: Promise<JoinStep>) => {
    setView({ step: "running" })
    const next = await joining.catch(
      () => ({ step: "failed", reason: "unavailable" }) as const,
    )
    if (next.step === "done") {
      setView(null)
      sheet.end({ kind: "joined", result: next.result })
      return
    }
    setView(next)
    if (next.step === "ask") sheet.open()
  }

  return {
    view,
    begin: async () => {
      if (session.identity) await follow(client.beginJoin(session.identity))
    },
    answer: (choice: "add" | "doNotAdd") => follow(client.answerJoin(choice)),
    /** Both sides stay as they were, and the student is signed out. */
    cancel: async () => {
      await client.cancelJoin()
      await session.end()
      setView(null)
    },
  }
}

export type Join = ReturnType<typeof useJoin>
