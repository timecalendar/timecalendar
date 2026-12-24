import { useCallback, useMemo, useState } from "react"
import type { Deletion, DeletionState } from "../data/accountContext"
import type { Account } from "../data/accountSource"
import type { Visits } from "./useVisits"

/** With the account that was deleted: the page can have another one since. */
type Started = Deletion & { account: Account }

/**
 * What follows a deletion on the server: the data leaves this browser, then the
 * session ends, whether that worked or not. All of it is for the session that
 * began it: once the page has another one, it shows nothing and does nothing.
 */
export function useDeletion(
  account: Account | null,
  { visit, endVisit, session, isCurrent }: Visits,
): DeletionState {
  const [last, setLast] = useState<Started | null>(null)
  const started = last?.account.session.id === session ? last : null

  const remove = useCallback(
    async (of: Account) => {
      const { client, session: ending } = of
      const to = (removal: Deletion["removal"]) =>
        setLast((shown) =>
          shown?.account === of ? { ...shown, removal } : shown,
        )
      to("running")
      const isRemoved = await client.accountDeleted().then(
        () => true,
        () => false,
      )
      // The session of this browser is somebody else's now.
      if (!isCurrent(ending.id)) return
      await ending.end()
      // The end of the session removes what the client does not know of.
      const left = ending.left.get()
      const isCleaned = left?.because !== "signedOut" || left.isCleaned
      to(isRemoved && isCleaned ? "done" : "failed")
    },
    [isCurrent],
  )

  return useMemo(
    () => ({
      deletion: started,
      begin: async (apple) => {
        if (!account || !isCurrent(account.session.id)) return
        // The answer came too late: the account has left this page. A sync can
        // also learn of the deletion first, and that is still this session.
        const { status } = account.client.getState()
        if (visit.isOver && status !== "accountDeleted") return
        endVisit()
        setLast({ account, apple, removal: "running" })
        await remove(account)
      },
      retry: async () => {
        if (started) await remove(started.account)
      },
      close: async () => {
        if (!started) return
        const { client, session: ended } = started.account
        await client.closeAccountDeleted()
        if (!isCurrent(ended.id)) return
        await ended.left.close()
        setLast(null)
      },
    }),
    [account, visit, endVisit, isCurrent, started, remove],
  )
}
