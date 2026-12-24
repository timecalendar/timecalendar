import { useAction } from "../business/useAction"
import { useAccount } from "../data/accountContext"
import { AccountGonePageUI, type Gone } from "./AccountGonePageUI"

/** The page that replaces the calendar, until the student has read it. */
export function AccountGone() {
  const { session, deleting } = useAccount()
  const { isRunning, run } = useAction()
  const { deletion } = deleting
  const left = session.left.get()

  const readGone = (): Gone | null => {
    if (deletion) return { because: "deleted", ...deletion }
    if (left?.because !== "signedOut") return left
    return { ...left, method: session.identity?.method ?? null }
  }
  const gone = readGone()
  if (!gone) return null

  return (
    <AccountGonePageUI
      gone={gone}
      isRunning={isRunning}
      onClose={() => void run(deletion ? deleting.close : session.left.close)}
      onRetry={() =>
        void (deletion ? deleting.retry() : run(session.left.clean))
      }
    />
  )
}
