import { useEffect, useEffectEvent, useState } from "react"
import { useTranslation } from "react-i18next"
import { ResponsiveSheet } from "@timecalendar/design/components"
import { useFocusFallback } from "@/modules/calendar/business/useFocusFallback"
import { isSignedIn } from "../business/accountState"
import { joiningTitle } from "../business/joiningSheet"
import { useAction } from "../business/useAction"
import { useJoin } from "../business/useJoin"
import { useUnsentWarning } from "../business/useUnsentWarning"
import { useAccount, useAccountSheet } from "../data/accountContext"
import type { Arrival } from "../data/accountSource"
import { AccountSheetContent } from "./AccountSheetContent"
import { DeleteAccountSheet } from "./DeleteAccountSheet"
import { joiningSymbol } from "./joiningSymbol"
import { OtherDevicesSheet } from "./OtherDevicesSheet"
import { RefusedSheet } from "./RefusedSheet"
import { ReloadSheet } from "./ReloadSheet"
import type { AccountDialog } from "./SignedInPanel"
import { SignOutSheet } from "./SignOutSheet"

/** The dialog that some arrivals open with the sheet. */
const dialogOf = (why: Arrival | null): AccountDialog | null => {
  if (why === "signOut") return why
  return why?.startsWith("apple") ? "delete" : null
}

/** The calendar, which the sheet covers when a sign-in comes back. */
const calendar = {
  get current() {
    return document.querySelector<HTMLElement>("main")
  },
}

/**
 * Everything about the account, in one sheet of the calendar: signing in,
 * joining, the state of the sync, and leaving. It is always there, open or not,
 * and also asks before a tab with unsent edits is closed.
 */
export function AccountSheet() {
  const { t } = useTranslation("account")
  const { state, session } = useAccount()
  const why = session.arrival
  const sheet = useAccountSheet()
  const join = useJoin()
  const { isRunning, run } = useAction()
  const [dialog, setDialog] = useState(() => dialogOf(why))
  const [arrival, setArrival] = useState(why)
  useUnsentWarning(state)
  // After a sign-in, the sheet opened by itself: no button gets the focus back.
  useFocusFallback(calendar, sheet.isOpen)

  const arrive = useEffectEvent(() => {
    if (!why) return
    sheet.open()
    if (why === "signedIn" || why === "back")
      void join.begin({ isQuiet: why === "back" })
  })
  useEffect(() => arrive(), [])

  const question = sheet.joined ? null : join.question

  const close = () => {
    setArrival(null)
    setDialog(null)
    // Closing the question is [Cancel]: nothing changes on either side.
    if (question) {
      void run(async () => {
        await join.cancel()
        sheet.close()
      })
      return
    }
    sheet.close()
  }

  const title = () => {
    if (question) return t(joiningTitle(question))
    return t("title")
  }

  // Never before the sheet: the dialog opened last is the one on top. It stays
  // until the page is empty, once the client has let the account go.
  const canLeave =
    sheet.isOpen && (dialog === "signOut" || isSignedIn(state)) && !sheet.joined
  const closeDialog = () => setDialog(null)
  return (
    <>
      <ResponsiveSheet
        open={sheet.isOpen}
        onClose={close}
        dismissDisabled={isRunning}
        title={title()}
        quietTitle={!question}
        symbol={question ? joiningSymbol(question) : undefined}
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
      <ReloadSheet
        open={canLeave && dialog === "reload"}
        onClose={closeDialog}
      />
    </>
  )
}
