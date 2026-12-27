import CloudOffRounded from "@mui/icons-material/CloudOffRounded"
import DeleteOutlineRounded from "@mui/icons-material/DeleteOutlineRounded"
import DevicesRounded from "@mui/icons-material/DevicesRounded"
import LogoutRounded from "@mui/icons-material/LogoutRounded"
import Alert from "@mui/material/Alert"
import Stack from "@mui/material/Stack"
import type { SignedInState } from "@timecalendar/client-core/sync"
import { useTranslation } from "react-i18next"
import { AppButton, RowCard, RowItem } from "@timecalendar/design/components"
import { hasUnsent, keepsNothing } from "../business/accountState"
import { useAccount } from "../data/accountContext"
import { CalendarOfBefore } from "./CalendarOfBefore"
import { IdentityRowUI } from "./IdentityRowUI"
import { OfferedTexts } from "./OfferedTexts"
import { SessionEndedPanel } from "./SessionEndedPanel"
import { StateHeroUI } from "./StateHeroUI"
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

/** The account screen: the state of the sync, who is signed in, and how to leave. */
export function SignedInPanel({
  state,
  onOpen,
  onStartAgain,
}: SignedInPanelProps) {
  const { t } = useTranslation("account")
  const { session } = useAccount()
  const hasEnded = state.status === "sessionEnded"
  return (
    <Stack spacing={5}>
      {state.status === "sessionEnded" ? (
        <SessionEndedPanel state={state} />
      ) : state.status === "notStarted" ? (
        <StateHeroUI
          icon={<CloudOffRounded />}
          tone="warning"
          title={t("state.notStartedTitle")}
          text={t(
            keepsNothing(state)
              ? "state.notStartedUnsaved"
              : "state.notStarted",
          )}
          action={
            <AppButton onClick={onStartAgain}>{t("state.resume")}</AppButton>
          }
        />
      ) : (
        <SyncStateLine
          state={state}
          onViewRefused={() => onOpen("refused")}
          onAskReload={() => onOpen("reload")}
        />
      )}
      {state.keeps === "nothing" && hasUnsent(state) && (
        <Alert severity="warning">{t("state.unsentLimit")}</Alert>
      )}
      <OfferedTexts />
      <CalendarOfBefore />
      <RowCard>
        {session.identity && (
          <IdentityRowUI identity={session.identity} hasEnded={hasEnded} />
        )}
        <RowItem
          icon={<LogoutRounded />}
          title={t("signOut.open")}
          onClick={() => onOpen("signOut")}
        />
        {/* Without a session, only a new sign-in can reach the account. */}
        {!hasEnded && (
          <RowItem
            icon={<DevicesRounded />}
            title={t("otherDevices.open")}
            onClick={() => onOpen("otherDevices")}
          />
        )}
      </RowCard>
      {!hasEnded && (
        <AppButton
          variant="text"
          color="error"
          startIcon={<DeleteOutlineRounded />}
          onClick={() => onOpen("delete")}
        >
          {t("delete.open")}
        </AppButton>
      )}
    </Stack>
  )
}
