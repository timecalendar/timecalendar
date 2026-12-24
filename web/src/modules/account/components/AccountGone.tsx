import { useState } from "react"
import { useAction } from "../business/useAction"
import { useAccount } from "../data/accountContext"
import { AccountGonePageUI, type Gone } from "./AccountGonePageUI"

/** The page that replaces the calendar, until the student has read it. */
export function AccountGone() {
  const { session, deleting } = useAccount()
  const { isRunning, run } = useAction()
  const [isStuck, setIsStuck] = useState(false)
  const { deletion } = deleting
  const left = session.left.get()

  const readGone = (): Gone | null => {
    if (deletion) return { because: "deleted", ...deletion }
    if (left?.because !== "signedOut") return left
    return { ...left, method: session.identity?.method ?? null }
  }
  const gone = readGone()
  if (!gone) return null

  const closeLeft = async () => {
    setIsStuck(false)
    try {
      await session.left.close()
    } catch (error) {
      if (!session.left.get()) throw error
    }
    // The session keeps the page empty: it cannot show what is in this browser.
    setIsStuck(session.left.get() !== null)
  }
  return (
    <AccountGonePageUI
      gone={gone}
      isRunning={isRunning}
      isStuck={isStuck}
      onClose={() => void run(deletion ? deleting.close : closeLeft)}
      onRetry={() =>
        void (deletion ? deleting.retry() : run(session.left.clean))
      }
    />
  )
}
