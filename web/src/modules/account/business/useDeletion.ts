import { useCallback, useMemo, useState } from "react"
import type { Deletion, DeletionState } from "../data/accountContext"
import type { Account } from "../data/accountSource"

/**
 * What follows a deletion on the server: the data leaves this browser, then the
 * session ends, whether that worked or not.
 */
export function useDeletion(account: Account | null): DeletionState {
  const [deletion, setDeletion] = useState<Deletion | null>(null)
  const begin = useCallback(
    async (apple: Deletion["apple"]) => {
      // The answer came too late: this browser is somebody else's now.
      if (!account || account.session.left.get()?.because === "otherAccount")
        return
      setDeletion({ apple })
      // The end of the session removes what the client could not.
      await account.client.accountDeleted().catch(() => undefined)
      await account.session.end({ isDeleted: true })
    },
    [account],
  )
  return useMemo(() => ({ deletion, begin }), [deletion, begin])
}
