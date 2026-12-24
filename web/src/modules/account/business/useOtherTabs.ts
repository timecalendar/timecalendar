import { useEffect, useState } from "react"
import { useAccount } from "../data/accountContext"

/** Whether signing out empties other tabs. Null until this browser answers. */
export function useOtherTabs() {
  const { session } = useAccount()
  const [hasOtherTabs, setHasOtherTabs] = useState<boolean | null>(null)
  useEffect(() => {
    let isShown = true
    const answer = (value: boolean) => {
      if (isShown) setHasOtherTabs(value)
    }
    // A browser that cannot tell must not hold the sign-out back.
    session.hasOtherTabs().then(answer, () => answer(false))
    return () => {
      isShown = false
    }
  }, [session])
  return hasOtherTabs
}
