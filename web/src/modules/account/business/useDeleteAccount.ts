import type { SyncStatus } from "@timecalendar/client-core/sync"
import { useState } from "react"
import { useAccount } from "../data/accountContext"
import type { Arrival } from "../data/accountSource"
import { useAction } from "./useAction"

/** Only these come from an account that has just answered. */
const ANSWERED: readonly SyncStatus[] = ["upToDate", "waiting", "itemsRefused"]

type Problem = "failed" | "unknown" | "otherPerson"

/** What went wrong at Apple. Nothing was deleted then. */
const problemOf = (arrival: Arrival | null): Problem | null => {
  if (arrival === "appleOther") return "otherPerson"
  return arrival === "appleFailed" ? "failed" : null
}

/** Deletes the account on the server. The rest is on a page of its own. */
export function useDeleteAccount() {
  const { client, session, deleting } = useAccount()
  const { isRunning, run } = useAction()
  const [problem, setProblem] = useState(() => problemOf(session.arrival))
  const usesApple = session.identity?.method === "apple"

  /**
   * The answer can be lost after the account was deleted: asks again. Null when
   * that fails: what this page knew before says nothing.
   */
  const askServer = () =>
    client.syncNow().then(
      ({ state }) => state.status,
      () => null,
    )

  const erase = () =>
    void run(async () => {
      // The try before may have deleted it: a refusal proves nothing then.
      const isUnsure = problem === "unknown"
      setProblem(null)
      const answer = await session.deleteAccount().catch(() => null)
      if (answer === "notDeleted" && !isUnsure) return setProblem("failed")
      if (answer && answer !== "notDeleted") {
        const isWithdrawn = answer.apple === "withdrawn"
        await deleting.begin(
          usesApple ? (isWithdrawn ? "withdrawn" : "byHand") : null,
        )
        return
      }
      const status = await askServer()
      // The sync ends the page itself when our server says so.
      const isDeleted = session.left.get()?.because === "deleted"
      if (isDeleted || status === "accountDeleted")
        await deleting.begin(usesApple ? "byHand" : null)
      else
        setProblem(status && ANSWERED.includes(status) ? "failed" : "unknown")
    })

  return { isRunning, problem, usesApple, erase }
}

export type DeleteAccount = ReturnType<typeof useDeleteAccount>
