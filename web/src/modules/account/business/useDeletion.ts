import { useCallback, useMemo, useState } from "react"
import type { PageVisit } from "@/lib/pageVisit"
import type { Deletion, DeletionState } from "../data/accountContext"
import type { Account } from "../data/accountSource"

/**
 * What follows a deletion on the server: the data leaves this browser, then the
 * session ends, whether that worked or not.
 */
export function useDeletion(
  account: Account | null,
  visit: PageVisit,
  endVisit: () => void,
): DeletionState {
  const [deletion, setDeletion] = useState<Deletion | null>(null)

  const remove = useCallback(async () => {
    if (!account) return
    const { client, session } = account
    const to = (removal: Deletion["removal"]) =>
      setDeletion((shown) => shown && { ...shown, removal })
    to("running")
    const isRemoved = await client.accountDeleted().then(
      () => true,
      () => false,
    )
    await session.end()
    to(isRemoved ? "done" : "failed")
  }, [account])

  return useMemo(
    () => ({
      deletion,
      begin: async (apple) => {
        // The answer came too late: this page is somebody else's. A sync can
        // also learn of the deletion first, and that is still this person.
        const status = account?.client.getState().status
        if (visit.isOver && status !== "accountDeleted") return
        endVisit()
        setDeletion({ apple, removal: "running" })
        await remove()
      },
      retry: remove,
      close: async () => {
        await account?.client.closeAccountDeleted()
        await account?.session.left.close()
        setDeletion(null)
      },
    }),
    [account, visit, endVisit, deletion, remove],
  )
}
