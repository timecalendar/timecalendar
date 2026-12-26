import { useCallback, useMemo, useState } from "react"
import type { ChoosingState } from "../data/accountContext"
import type { Account } from "../data/accountSource"

/**
 * [Try another sign-in]. The page of the sign-out takes the place of the sheet,
 * so what comes after it is remembered here.
 */
export function useChoosing(account: Account | null): ChoosingState {
  const [isChoosing, setIsChoosing] = useState(false)
  const begin = useCallback(
    async (leave: () => Promise<void>) => {
      setIsChoosing(true)
      try {
        await leave()
      } finally {
        // The account stayed, joined from another tab for one.
        if (!account?.session.left.get()) setIsChoosing(false)
      }
    },
    [account],
  )
  return useMemo(() => ({ isChoosing, begin }), [isChoosing, begin])
}
