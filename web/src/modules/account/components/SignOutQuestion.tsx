import Alert from "@mui/material/Alert"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { useEffect, useRef } from "react"
import { useTranslation } from "react-i18next"
import { AppButton } from "@timecalendar/design/components"
import { dayOf } from "../business/moments"
import { useSignOut } from "../business/useSignOut"
import { useAccount } from "../data/accountContext"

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
  const warning = useRef<HTMLDivElement>(null)
  const { list, askedAgain, isRunning, read, remove, putBack } = useSignOut()
  const count = list?.count ?? 0
  const onlyRefused = count > 0 && list?.waiting.length === 0
  const setAside = "setAside" in state ? state.setAside : null

  // A second press of the same key must not confirm the new number.
  useEffect(() => {
    if (askedAgain > 0) warning.current?.focus()
  }, [askedAgain])

  return (
    <Stack spacing={4}>
      <Typography>{t("signOut.body")}</Typography>
      {count > 0 && (
        <Alert ref={warning} severity="warning" tabIndex={-1}>
          {t("signOut.lost", { count })}
        </Alert>
      )}
      <Stack spacing={2}>
        {onlyRefused && (
          <AppButton disabled={isRunning} onClick={onViewRefused}>
            {t("state.view")}
          </AppButton>
        )}
        {(list ? count > 0 && !onlyRefused : !isRunning) && (
          <AppButton disabled={isRunning} onClick={read}>
            {t("signOut.retry")}
          </AppButton>
        )}
        <AppButton
          color={count > 0 ? "error" : "primary"}
          variant={count > 0 ? "outlined" : "contained"}
          loading={isRunning}
          disabled={!list}
          onClick={remove}
        >
          {t(count > 0 ? "signOut.anyway" : "signOut.open")}
        </AppButton>
        {setAside && (
          <AppButton
            variant="outlined"
            disabled={isRunning || !list}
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
