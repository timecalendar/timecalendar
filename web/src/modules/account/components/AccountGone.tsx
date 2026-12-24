import { useAction } from "../business/useAction"
import { useAccount } from "../data/accountContext"
import { AccountGonePageUI, type Gone } from "./AccountGonePageUI"

/** The page that replaces the calendar, until the student has read it. */
export function AccountGone() {
  const { client, session, sheet } = useAccount()
  const { isRunning, run } = useAction()
  const { ending } = sheet

  const gone: Gone =
    ending?.kind === "deleted"
      ? ending
      : session.left.get() === "otherAccount"
        ? { kind: "otherAccount" }
        : { kind: "signedOut", method: session.identity?.method ?? null }

  const close = () =>
    void run(async () => {
      if (ending?.kind === "deleted") await client.closeAccountDeleted()
      await session.left.close()
      sheet.close()
    })
  return <AccountGonePageUI gone={gone} isClosing={isRunning} onClose={close} />
}
