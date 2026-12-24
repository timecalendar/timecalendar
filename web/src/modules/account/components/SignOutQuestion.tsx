import Alert from "@mui/material/Alert"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { useTranslation } from "react-i18next"
import { AppButton } from "@timecalendar/design/components"
import { dayOf } from "../business/moments"
import { useNews } from "../business/useNews"
import { useSignOut } from "../business/useSignOut"
import { useAccount } from "../data/accountContext"
import { LossWarning } from "./LossWarning"

export type SignOutQuestionProps = {
  onClose: () => void
  onViewRefused: () => void
}

/**
 * Sends what waits, then says how many items would be lost, refused ones
 * included. An edit made meanwhile, in another tab too, shows the new number and
 * asks again.
 */
export function SignOutQuestion({
  onClose,
  onViewRefused,
}: SignOutQuestionProps) {
  const { t, i18n } = useTranslation("account")
  const { state } = useAccount()
  const { loss, askedAgain, isRunning, read, signOut, putBack } = useSignOut()
  const news = useNews(askedAgain)
  const count = loss?.count ?? 0
  const onlyRefused = count > 0 && loss?.own.refused.length === count
  const setAside = "setAside" in state ? state.setAside : null

  return (
    <Stack spacing={4}>
      <Typography>{t("signOut.body")}</Typography>
      <Stack ref={news} tabIndex={-1} spacing={3} sx={{ outline: "none" }}>
        {loss?.rest.hasOtherTabs && (
          <Alert severity="warning">{t("signOut.otherTabs")}</Alert>
        )}
        <LossWarning loss={loss} />
      </Stack>
      <Stack spacing={2}>
        {onlyRefused && (
          <AppButton disabled={isRunning} onClick={onViewRefused}>
            {t("state.view")}
          </AppButton>
        )}
        {(loss ? count > 0 && !onlyRefused : !isRunning) && (
          <AppButton disabled={isRunning} onClick={read}>
            {t("signOut.retry")}
          </AppButton>
        )}
        <AppButton
          color={count > 0 ? "error" : "primary"}
          variant={count > 0 ? "outlined" : "contained"}
          loading={isRunning}
          disabled={!loss}
          onClick={signOut}
        >
          {t(count > 0 ? "signOut.anyway" : "signOut.open")}
        </AppButton>
        {setAside && (
          <AppButton
            variant="outlined"
            disabled={isRunning || !loss}
            onClick={putBack}
          >
            {t("signOut.putBack", {
              date: dayOf(setAside.savedAt, i18n.language),
            })}
          </AppButton>
        )}
        <AppButton variant="text" onClick={onClose}>
          {t("cancel")}
        </AppButton>
      </Stack>
    </Stack>
  )
}
