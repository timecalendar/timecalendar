import type { SyncState, SyncStatus } from "@timecalendar/client-core/sync"
import { useState } from "react"
import { useAccount } from "../data/accountContext"
import { useAction } from "./useAction"

/** Only these come from an account that has just answered. */
const ANSWERED: readonly SyncStatus[] = ["upToDate", "waiting", "itemsRefused"]

/** Deletes the account on the server. The rest is on a page of its own. */
export function useDeleteAccount() {
  const { client, session, deleting } = useAccount()
  const { isRunning, run } = useAction()
  const [problem, setProblem] = useState<"failed" | "unknown" | null>(null)
  const usesApple = session.identity?.method === "apple"

  /** The answer can be lost after the account was deleted: asks again. */
  const askServer = async (): Promise<SyncState> => {
    try {
      return (await client.syncNow()).state
    } catch {
      return client.getState()
    }
  }

  const erase = () =>
    void run(async () => {
      setProblem(null)
      const answer = await session.deleteAccount().catch(() => null)
      if (answer) {
        const isWithdrawn = answer.apple === "withdrawn"
        await deleting.begin(
          usesApple ? (isWithdrawn ? "withdrawn" : "byHand") : null,
        )
        return
      }
      const { status } = await askServer()
      if (status === "accountDeleted")
        await deleting.begin(usesApple ? "byHand" : null)
      else setProblem(ANSWERED.includes(status) ? "failed" : "unknown")
    })

  return { isRunning, problem, usesApple, erase }
}

export type DeleteAccount = ReturnType<typeof useDeleteAccount>
