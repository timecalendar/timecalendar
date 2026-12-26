import type { JoinStep } from "@timecalendar/client-core/sync"
import { useState } from "react"
import { isSignedIn } from "./accountState"
import { useAccount, useAccountSheet } from "../data/accountContext"

export type JoinView =
  | { step: "running" }
  | Exclude<JoinStep, { step: "done" }>
  | null

/**
 * Joining the data of this browser to the account, from the sign-in to its last
 * screen. The sheet can be closed while it runs: it opens again for a question.
 */
export function useJoin() {
  const { state, client, session } = useAccount()
  const sheet = useAccountSheet()
  const [view, setView] = useState<JoinView>(null)
  const [isCancelling, setIsCancelling] = useState(false)
  const [isJoinedBefore, setIsJoinedBefore] = useState(false)
  // It names calendars and a person: it goes when joining stops elsewhere.
  const isAsking = state.status === "joining" || isCancelling

  /** `isQuiet` ends without a word, when no value was replaced. */
  const follow = async (joining: Promise<JoinStep>, isQuiet = false) => {
    setView({ step: "running" })
    const next = await joining.catch(
      () => ({ step: "failed", reason: "unavailable" }) as const,
    )
    if (next.step === "done") {
      setView(null)
      sheet.endJoining(next.result)
      if (isQuiet && next.result.differences.length === 0) sheet.close()
      return
    }
    setView(next)
    if (next.step === "ask") sheet.open()
  }

  return {
    view,
    question: view?.step === "ask" && isAsking ? view.sheet : null,
    /** The account was already here: [Cancel] goes back to it, signed in. */
    isJoinedBefore,
    begin: (options?: { isQuiet: boolean }) => {
      if (state.status !== "joining") setIsJoinedBefore(isSignedIn(state))
      return follow(session.join(), options?.isQuiet)
    },
    answer: (choice: "add" | "doNotAdd") => follow(client.answerJoin(choice)),
    /** Both sides stay as they were. Ends a first sign-in. */
    cancel: async () => {
      setIsCancelling(true)
      try {
        await client.cancelJoin()
        await session.end()
        setView(null)
      } finally {
        setIsCancelling(false)
      }
    },
  }
}

export type Join = ReturnType<typeof useJoin>
