import { useAction } from "../business/useAction"
import { useAccount } from "../data/accountContext"
import { AccountGonePageUI, type Gone } from "./AccountGonePageUI"

/** The page that replaces the calendar, until the student has read it. */
export function AccountGone() {
  const { session, deleting } = useAccount()
  const { isRunning, run } = useAction()
  const { deletion } = deleting

  const gone: Gone = deletion
    ? { kind: "deleted", ...deletion }
    : session.left.get() === "otherAccount"
      ? { kind: "otherAccount" }
      : { kind: "signedOut", method: session.identity?.method ?? null }

  return (
    <AccountGonePageUI
      gone={gone}
      isClosing={isRunning}
      onClose={() => void run(deletion ? deleting.close : session.left.close)}
      onRetry={() => void deleting.retry()}
    />
  )
}
