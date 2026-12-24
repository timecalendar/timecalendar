import { useQueryClient } from "@tanstack/react-query"
import { useLayoutEffect, useState } from "react"
import { toast } from "sonner"
import type { PageVisit } from "@/lib/pageVisit"
import type { Account } from "../data/accountSource"

/**
 * What the student does on this page. It ends once, when something takes the
 * place of the calendar: messages and answers of our server that are still here
 * go away, and those that come later are not shown.
 */
export function useVisit(account: Account | null): PageVisit {
  const queryClient = useQueryClient()
  const [visit] = useState(() => {
    let isOver = false
    return {
      get isOver() {
        return isOver
      },
      end: () => {
        isOver = true
      },
    }
  })

  useLayoutEffect(() => {
    if (!account) return
    const { left, question } = account.session
    const follow = () => {
      if (visit.isOver || !(left.get() || question.get())) return
      visit.end()
      toast.dismiss()
      void queryClient.cancelQueries()
      queryClient.clear()
    }
    follow()
    const unfollow = [left.subscribe(follow), question.subscribe(follow)]
    return () => unfollow.forEach((stop) => stop())
  }, [account, queryClient, visit])

  return visit
}
