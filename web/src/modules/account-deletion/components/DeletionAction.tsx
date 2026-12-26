import Box from "@mui/material/Box"
import { useHydrated } from "@tanstack/react-router"
import { useTranslation } from "react-i18next"
import type { SignInNotice } from "@/lib/session/returnPath"
import { SectionUI } from "@/modules/privacy-policy/components/SectionUI"
import { AppButton } from "@timecalendar/design/components"
import { useDeletion } from "../business/useDeletion"
import type { DeletionLanguage } from "../constants"
import type { DeletionState } from "../types/deletion"
import { DeletionDialogUI } from "./DeletionDialogUI"
import { NotRemovedUI } from "./NotRemovedUI"
import { OutcomeUI } from "./OutcomeUI"
import { SignedInUI } from "./SignedInUI"
import { SignInToDeleteUI } from "./SignInToDeleteUI"

export type DeletionActionProps = {
  lang: DeletionLanguage
  state: DeletionState
  notice?: SignInNotice
}

/** Sign in, confirm, delete. */
export function DeletionAction({ lang, state, notice }: DeletionActionProps) {
  const { t } = useTranslation("accountDeletion", { lng: lang })
  const { outcome, removal, dialog, ...actions } = useDeletion(state, notice)
  // The server draws the buttons before the page can hear a click.
  const isReady = useHydrated()
  const isDeleted = outcome === "deleted" || outcome === "deletedApple"
  return (
    <SectionUI id="delete" title={t("action.title")}>
      {outcome && <OutcomeUI lang={lang} outcome={outcome} />}
      {isDeleted && removal && (
        <NotRemovedUI
          lang={lang}
          isRunning={removal.isRunning}
          onRetry={removal.retry}
        />
      )}
      {state.status === "unavailable" && !isDeleted && (
        <>
          {!outcome && <p>{t("notice.unavailable")}</p>}
          <Box>
            <AppButton
              variant="outlined"
              onClick={actions.retry}
              disabled={!isReady}
            >
              {t("action.retry")}
            </AppButton>
          </Box>
        </>
      )}
      {state.status === "signedOut" && !isDeleted && (
        <SignInToDeleteUI lang={lang} />
      )}
      {state.status === "signedIn" && !isDeleted && (
        <SignedInUI
          lang={lang}
          address={state.address}
          account={state.account.status}
          isReady={isReady}
          isSigningOut={actions.isSigningOut}
          onDelete={actions.open}
          onSignOut={actions.signOut}
        />
      )}
      <DeletionDialogUI lang={lang} {...dialog} />
    </SectionUI>
  )
}
