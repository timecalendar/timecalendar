import { reloadPage } from "../business/reloadPage"
import { useAction } from "../business/useAction"
import { useAccount } from "../data/accountContext"
import { AccountGonePageUI } from "./AccountGonePageUI"

/** The page that replaces the calendar, until the student loads it again. */
export function AccountGone() {
  const { session, deleting } = useAccount()
  const { isRunning, run } = useAction()
  // It comes a moment after a deletion from this page.
  const left = session.left.get()
  const deletion = left?.because === "otherAccount" ? null : deleting.deletion
  return (
    <AccountGonePageUI
      because={deletion ? "deletedHere" : (left?.because ?? "signedOut")}
      lost={deletion ? 0 : (left?.lost ?? 0)}
      isCleaned={left?.isCleaned ?? null}
      isRetrying={isRunning}
      method={session.identity?.method ?? null}
      isAppleByHand={deletion?.apple === "byHand"}
      onLoad={() => void reloadPage()}
      onRetry={() => void run(session.left.clean)}
    />
  )
}
