import { useEffect, useState } from "react"
import { useAccount } from "../data/accountContext"

/**
 * This page keeps nothing, and the calendar that this browser held is hidden
 * under the account. False until that is known.
 */
export function useComesBack() {
  const { state, session } = useAccount()
  const [comesBack, setComesBack] = useState(false)
  const isTemporary = "keeps" in state && state.keeps === "nothing"

  useEffect(() => {
    if (!isTemporary) return
    let isCurrent = true
    void session.readRest().then(
      (rest) => isCurrent && setComesBack(rest.comesBack),
      () => undefined,
    )
    return () => {
      isCurrent = false
    }
  }, [isTemporary, session])

  return isTemporary && comesBack
}
