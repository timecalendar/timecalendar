import { useEffect, useEffectEvent, useState } from "react"
import { useTranslation } from "react-i18next"
import { ResponsiveSheet } from "@timecalendar/design/components"
import { isSignedIn } from "../business/accountState"
import { joiningTitle } from "../business/joiningSheet"
import { useAction } from "../business/useAction"
import { useJoin } from "../business/useJoin"
import { useUnsentWarning } from "../business/useUnsentWarning"
import { useAccount } from "../data/accountContext"
import { AccountSheetContent } from "./AccountSheetContent"
import { DeleteAccountSheet } from "./DeleteAccountSheet"
import { OtherDevicesSheet } from "./OtherDevicesSheet"
import { RefusedSheet } from "./RefusedSheet"
import type { AccountDialog } from "./SignedInPanel"
import { SignOutSheet } from "./SignOutSheet"

/**
 * Everything about the account, in one sheet of the calendar: signing in,
 * joining, the state of the sync, and leaving. It is always there, open or not,
 * and also asks before a tab with unsent edits is closed.
 */
export function AccountSheet() {
  const { t } = useTranslation("account")
  const { state, session, sheet } = useAccount()
  const join = useJoin()
  const { isRunning, run } = useAction()
  const [dialog, setDialog] = useState<AccountDialog | null>(
    session.arrival === "appleConfirmed" ? "delete" : null,
  )
  const [arrival, setArrival] = useState(session.arrival)
  useUnsentWarning(state)

  const arrive = useEffectEvent(() => {
    if (!session.arrival) return
    sheet.open()
    if (session.arrival === "signedIn") void join.begin()
  })
  useEffect(() => arrive(), [])

  const { ending } = sheet
  const question = join.view?.step === "ask" ? join.view.sheet : null

  const close = () => {
    setArrival(null)
    setDialog(null)
    // Closing the question is [Cancel]: nothing changes on either side.
    if (question && !ending) {
      void run(async () => {
        await join.cancel()
        sheet.close()
      })
      return
    }
    sheet.close()
  }

  const title = () => {
    if (!ending && question) return t(joiningTitle(question))
    return t("title")
  }

  // It stays there without a word, so that an arrival is dealt with only once.
  if (sheet.isGone) return null

  // Never before the sheet: the dialog opened last is the one on top.
  const canLeave = sheet.isOpen && isSignedIn(state) && !ending
  const closeDialog = () => setDialog(null)
  return (
    <>
      <ResponsiveSheet
        open={sheet.isOpen}
        onClose={close}
        dismissDisabled={isRunning}
        title={title()}
      >
        <AccountSheetContent
          join={join}
          problem={
            arrival === "signInFailed"
              ? "failed"
              : arrival === "signInUnavailable"
                ? "unavailable"
                : null
          }
          onOpen={setDialog}
          onClose={close}
        />
      </ResponsiveSheet>
      <SignOutSheet
        open={canLeave && dialog === "signOut"}
        onClose={closeDialog}
        onViewRefused={() => setDialog("refused")}
      />
      <OtherDevicesSheet
        open={canLeave && dialog === "otherDevices"}
        onClose={closeDialog}
      />
      <DeleteAccountSheet
        open={canLeave && dialog === "delete"}
        onClose={closeDialog}
      />
      <RefusedSheet
        open={canLeave && dialog === "refused"}
        onClose={closeDialog}
      />
    </>
  )
}
