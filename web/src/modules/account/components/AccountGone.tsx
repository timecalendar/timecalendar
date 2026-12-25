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
  const isDeleted = deletion !== null || left?.because === "deleted"
  // Our server ended the session of a deleted account with it.
  const isDone = isDeleted && left?.isRemovedHere
  return (
    <AccountGonePageUI
      because={deletion ? "deletedHere" : (left?.because ?? "signedOut")}
      lost={deletion ? 0 : (left?.lost ?? 0)}
      isCleaned={isDone || (left?.isCleaned ?? null)}
      isRemovedHere={left?.isRemovedHere ?? false}
      isFull={left?.isFull ?? false}
      hasBefore={left?.hasBefore ?? false}
      isRetrying={isRunning}
      method={session.identity?.method ?? null}
      isAppleByHand={deletion?.apple === "byHand"}
      onLoad={() => void reloadPage()}
      onRetry={() => void run(session.left.clean)}
    />
  )
}
