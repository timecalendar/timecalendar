import { useQueryClient } from "@tanstack/react-query"
import { useCallback, useLayoutEffect, useRef, useState } from "react"
import { toast } from "sonner"
import type { Account } from "../data/accountSource"
import { isSignedIn } from "./accountState"

type Visit = { isOver: boolean; number: number }
/** What the page shows: something of the account, or a page in its place. */
type Shown = { hasAccount: boolean; isReplaced: boolean }

/**
 * Joining tells nothing new: it can stop, and then says why, before anything of
 * the account is here.
 */
const readShown = (
  { client, session }: Account,
  before: Shown | null,
): Shown => {
  if (session.left.get() || session.question.get())
    return { hasAccount: false, isReplaced: true }
  const state = client.getState()
  return {
    hasAccount:
      state.status === "joining"
        ? (before?.hasAccount ?? false)
        : isSignedIn(state),
    isReplaced: false,
  }
}

/**
 * The visits of this page, one after another. When the account leaves it or the
 * session is another one, the visit is over: messages and answers of our server
 * that are still here go away, those that come later are not shown, and the new
 * number is the `key` that starts every screen again.
 */
export function useVisits(account: Account | null) {
  const queryClient = useQueryClient()
  const id = account?.session.id ?? null
  const [visit, setVisit] = useState<Visit>({ isOver: false, number: 0 })
  const current = useRef(visit)
  // The last session of this page, and its first visit. A page without one does
  // not end the visit: a student who signs in keeps what is on the screen.
  const [owner, setOwner] = useState({ session: id, firstVisit: 0 })
  const session = useRef(id)
  const shown = useRef<Shown | null>(null)
  const isOther = id !== null && id !== owner.session

  const endVisit = useCallback(() => {
    const { number } = current.current
    // At once, before the next render: work that is running looks at it.
    current.current.isOver = true
    current.current = { isOver: false, number: number + 1 }
    setVisit(current.current)
    toast.dismiss()
    void queryClient.cancelQueries()
    queryClient.clear()
  }, [queryClient])

  // Before the browser paints: nothing of one session is seen in another.
  useLayoutEffect(() => {
    if (!isOther) return
    session.current = id
    if (owner.session !== null) {
      shown.current = null
      endVisit()
    }
    setOwner({ session: id, firstVisit: current.current.number })
  }, [id, isOther, owner, endVisit])

  useLayoutEffect(() => {
    if (!account) return
    const { client, session: opened } = account
    const follow = () => {
      const before = shown.current
      const now = readShown(account, before)
      shown.current = now
      if (!before) return
      const hasLeft = before.hasAccount && !now.hasAccount
      if (hasLeft || (now.isReplaced && !before.isReplaced)) endVisit()
    }
    follow()
    const unfollow = [
      client.subscribe(follow),
      opened.left.subscribe(follow),
      opened.question.subscribe(follow),
    ]
    return () => unfollow.forEach((stop) => stop())
  }, [account, endVisit])

  /** Whether the session `of` is still the one of this page. */
  const isCurrent = useCallback(
    (of: string | null) => session.current === of,
    [],
  )
  return {
    visit,
    endVisit,
    session: owner.session,
    isCurrent,
    /** Another session is here, and the visit of the last one is not over yet. */
    isChanging: isOther && owner.session !== null,
    isFirstVisit: visit.number === owner.firstVisit,
  }
}

export type Visits = ReturnType<typeof useVisits>
