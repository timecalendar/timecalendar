import DeleteOutlineRounded from "@mui/icons-material/DeleteOutlineRounded"
import Divider from "@mui/material/Divider"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import type { SignedInState } from "@timecalendar/client-core/sync"
import { useTranslation } from "react-i18next"
import { AppButton } from "@timecalendar/design/components"
import { hasUnsent, keepsNothing } from "../business/accountState"
import { useAccount } from "../data/accountContext"
import { CalendarOfBefore } from "./CalendarOfBefore"
import { IdentityLineUI } from "./IdentityLineUI"
import { OfferedTexts } from "./OfferedTexts"
import { SessionEndedPanel } from "./SessionEndedPanel"
import { SyncStateLine } from "./SyncStateLine"

/** The dialogs above the account screen, one at a time. */
export type AccountDialog =
  | "signOut"
  | "otherDevices"
  | "delete"
  | "refused"
  | "reload"

export type SignedInPanelProps = {
  state: SignedInState
  onOpen: (dialog: AccountDialog) => void
  /** Starts an account that our server no longer has. */
  onStartAgain: () => void
}

/** The account screen: who is signed in, one line of state, and how to leave. */
export function SignedInPanel({
  state,
  onOpen,
  onStartAgain,
}: SignedInPanelProps) {
  const { t } = useTranslation("account")
  const { session } = useAccount()
  return (
    <Stack spacing={4}>
      {session.identity && (
        <IdentityLineUI
          identity={session.identity}
          hasEnded={state.status === "sessionEnded"}
        />
      )}
      {state.status === "sessionEnded" ? (
        <SessionEndedPanel state={state} onSignOut={() => onOpen("signOut")} />
      ) : state.status === "notStarted" ? (
        <Stack spacing={3}>
          <Typography component="h3" variant="h3">
            {t("state.notStartedTitle")}
          </Typography>
          <Typography>
            {t(
              keepsNothing(state)
                ? "state.notStartedUnsaved"
                : "state.notStarted",
            )}
          </Typography>
          <AppButton onClick={onStartAgain}>{t("state.resume")}</AppButton>
        </Stack>
      ) : (
        <SyncStateLine
          state={state}
          onViewRefused={() => onOpen("refused")}
          onAskReload={() => onOpen("reload")}
        />
      )}
      {state.keeps === "nothing" && hasUnsent(state) && (
        <Typography>{t("state.unsentLimit")}</Typography>
      )}
      <CalendarOfBefore />
      <OfferedTexts />
      {/* Without a session, only a new sign-in can reach the account. */}
      {state.status !== "sessionEnded" && (
        <>
          <Divider />
          <Stack spacing={2}>
            <AppButton variant="outlined" onClick={() => onOpen("signOut")}>
              {t("signOut.open")}
            </AppButton>
            <AppButton variant="text" onClick={() => onOpen("otherDevices")}>
              {t("otherDevices.open")}
            </AppButton>
            <AppButton
              variant="text"
              color="error"
              startIcon={<DeleteOutlineRounded />}
              onClick={() => onOpen("delete")}
            >
              {t("delete.open")}
            </AppButton>
          </Stack>
        </>
      )}
    </Stack>
  )
}
