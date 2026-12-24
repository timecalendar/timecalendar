import type { SyncClient, SyncMemory } from "@timecalendar/client-core/sync"

import { closedAccountControllerWasAccountDeleted } from "@/api/generated/accounts/accounts"
import { onOnlineRegained } from "@/api/query-managers"
import { db, syncState } from "@/db"
import { recordUnknownError } from "@/firebase"

/** The account this phone held, null when it never joined one. */
async function readAccountId(): Promise<string | null> {
  const [row] = await db.select({ memory: syncState.memory }).from(syncState)
  const memory = JSON.parse(row?.memory ?? "null") as SyncMemory | null
  return memory?.account ?? null
}

async function wasDeleted(): Promise<"yes" | "no" | "unknown"> {
  let account: string | null
  try {
    account = await readAccountId()
  } catch (error) {
    recordUnknownError(error, "account/ended-account")
    return "unknown"
  }
  if (account === null) return "no"
  try {
    const { closed } = await closedAccountControllerWasAccountDeleted(account)
    return closed ? "yes" : "no"
  } catch {
    return "unknown"
  }
}

/**
 * Says why the session ended: the account was deleted from another device, or the session
 * is over. Without an answer it is "over", and the question comes back with the network
 * and at the next start. Returns how to stop.
 */
export function explainEnding(
  client: Pick<SyncClient, "sessionEnded" | "accountDeleted">,
): () => void {
  let isStopped = false
  let isTold = false

  const ask = async () => {
    const deleted = await wasDeleted()
    if (isStopped) return
    if (deleted === "yes") {
      stop()
      // Leaving hears it, and forgets the session (`watchDeletedAccount`).
      await client.accountDeleted()
      return
    }
    if (deleted === "no") stopListening()
    if (!isTold) {
      isTold = true
      await client.sessionEnded()
    }
  }
  const run = () =>
    void ask().catch((error: unknown) =>
      recordUnknownError(error, "account/ended"),
    )

  const stopListening = onOnlineRegained(run)
  const stop = () => {
    isStopped = true
    stopListening()
  }
  run()
  return stop
}
