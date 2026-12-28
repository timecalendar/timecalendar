import DeleteOutlineRounded from "@mui/icons-material/DeleteOutlineRounded"
import Alert from "@mui/material/Alert"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { useTranslation } from "react-i18next"
import { AppButton, SheetAnswers } from "@timecalendar/design/components"
import { dayOf } from "../business/moments"
import { useNews } from "../business/useNews"
import { useSignOut } from "../business/useSignOut"
import { useAccount } from "../data/accountContext"
import { ChoiceUI } from "./ChoiceUI"
import { LossWarning } from "./LossWarning"
import { SignInAgain } from "./SignInAgain"

export type SignOutQuestionProps = {
  onClose: () => void
  onViewRefused: () => void
}

/**
 * Sends what waits, then says how many items would be lost, with those that the
 * account refused and the texts that are still offered. An edit made meanwhile,
 * in another tab too, shows the new number and asks again.
 */
export function SignOutQuestion({
  onClose,
  onViewRefused,
}: SignOutQuestionProps) {
  const { t, i18n } = useTranslation("account")
  const { state } = useAccount()
  const { loss, askedAgain, isRunning, hasRetried, ...actions } = useSignOut()
  const news = useNews(askedAgain)
  const count = loss?.count ?? 0
  // What another page did not send may wait too: only its number is known.
  const canSend = loss
    ? loss.own.waiting.length > 0 || loss.rest.unsent > 0
    : !isRunning
  // Nothing leaves this browser without a session.
  const mustSignIn = canSend && !!loss && state.status === "sessionEnded"
  const canView = !canSend && !!loss?.own.refused.length
  const { hasBefore = false, comesBack = false } = loss?.rest ?? {}
  const setAside =
    "setAside" in state && hasBefore && !comesBack ? state.setAside : null

  return (
    <Stack spacing={4}>
      <Typography sx={{ color: "text.secondary", textAlign: "center" }}>
        {t("signOut.body")}
      </Typography>
      <Stack ref={news} tabIndex={-1} spacing={3} sx={{ outline: "none" }}>
        {loss?.rest.hasOtherTabs && (
          <Alert severity="warning">{t("signOut.otherTabs")}</Alert>
        )}
        <LossWarning loss={loss} />
        {comesBack && (
          <Typography sx={{ color: "text.secondary", textAlign: "center" }}>
            {t("signOut.before")}
          </Typography>
        )}
      </Stack>
      <Typography
        role="status"
        // Nothing to see of it before a retry, not even the space around it.
        sx={{ "&:empty": { position: "absolute" } }}
      >
        {hasRetried && t(count > 0 ? "signOut.notAllSent" : "signOut.sent")}
      </Typography>
      <SheetAnswers
        stacked
        cancel={
          <AppButton variant="text" onClick={onClose}>
            {t("cancel")}
          </AppButton>
        }
      >
        {canView && (
          <AppButton disabled={isRunning} onClick={onViewRefused}>
            {t("state.view")}
          </AppButton>
        )}
        {mustSignIn && <SignInAgain />}
        {canSend && !mustSignIn && (
          <AppButton disabled={isRunning} onClick={actions.retry}>
            {t("signOut.retry")}
          </AppButton>
        )}
        <AppButton
          color={count > 0 ? "error" : "primary"}
          variant={count > 0 ? "outlined" : "contained"}
          startIcon={count > 0 && <DeleteOutlineRounded />}
          loading={isRunning}
          disabled={!loss}
          onClick={actions.signOut}
        >
          {t(count > 0 ? "signOut.anyway" : "signOut.open")}
        </AppButton>
        {setAside && (
          <ChoiceUI
            variant="outlined"
            hint={t("signOut.putBackHint")}
            disabled={isRunning || !loss}
            onClick={actions.putBack}
          >
            {t("signOut.putBack", {
              date: dayOf(setAside.savedAt, i18n.language),
            })}
          </ChoiceUI>
        )}
      </SheetAnswers>
    </Stack>
  )
}
