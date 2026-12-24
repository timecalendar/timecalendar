import { useQueryClient } from "@tanstack/react-query"
import { useCallback, useEffect, useRef, useState } from "react"
import { toast } from "sonner"
import type { Account } from "../data/accountSource"
import { isSignedIn } from "./accountState"

type Visit = { isOver: boolean; number: number }

/**
 * Whose account this page shows, null when it shows none. Joining tells nothing
 * new: it can stop, and then says why, before anything of the account is here.
 */
const readPerson = (
  { client, session }: Account,
  before: string | null,
): string | null => {
  if (session.left.get() !== null) return null
  const state = client.getState()
  if (state.status === "joining") return before
  return isSignedIn(state) ? (session.identity?.person ?? "") : null
}

/**
 * The visits of this page, one after another. When the account leaves it or is
 * somebody else's, the visit is over: messages and answers of our server that are
 * still here go away, those that come later are not shown, and the new number is
 * the `key` that starts every screen again.
 */
export function useVisits(account: Account | null) {
  const queryClient = useQueryClient()
  const [visit, setVisit] = useState<Visit>({ isOver: false, number: 0 })
  const current = useRef(visit)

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

  useEffect(() => {
    if (!account) return
    const { client, session } = account
    let person: string | null = null
    let hasLeft = session.left.get() !== null
    const follow = () => {
      const before = { person, hasLeft }
      person = readPerson(account, person)
      hasLeft = session.left.get() !== null
      const isGone = before.person !== null && person !== before.person
      if (isGone || (hasLeft && !before.hasLeft)) endVisit()
    }
    follow()
    const unfollow = [client.subscribe(follow), session.left.subscribe(follow)]
    return () => unfollow.forEach((stop) => stop())
  }, [account, endVisit])

  return { visit, endVisit }
}
