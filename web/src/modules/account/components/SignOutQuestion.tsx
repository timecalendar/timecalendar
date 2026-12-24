import Alert from "@mui/material/Alert"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { useTranslation } from "react-i18next"
import { AppButton } from "@timecalendar/design/components"
import { dayOf } from "../business/moments"
import { useLosing } from "../business/useLosing"
import { useOtherTabs } from "../business/useOtherTabs"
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
  const { state, client, session } = useAccount()
  const losing = useLosing()
  const hasOtherTabs = useOtherTabs()
  const { list, isRunning, read, confirm } = losing
  const count = list?.count ?? 0
  const onlyRefused = count > 0 && list?.waiting.length === 0
  // Nothing is confirmed before all of it could be read.
  const isUnread = !list || hasOtherTabs === null
  const setAside = "setAside" in state ? state.setAside : null

  return (
    <Stack spacing={4}>
      <Typography>{t("signOut.body")}</Typography>
      {hasOtherTabs && (
        <Alert severity="warning">{t("signOut.otherTabs")}</Alert>
      )}
      <LossWarning losing={losing} />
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
          disabled={isUnread}
          onClick={confirm(
            ({ revision }) => client.signOut("remove", revision),
            session.end,
          )}
        >
          {t(count > 0 ? "signOut.anyway" : "signOut.open")}
        </AppButton>
        {setAside && (
          <AppButton
            variant="outlined"
            disabled={isRunning || isUnread}
            onClick={confirm(
              ({ revision }) => client.putBack(revision),
              session.end,
            )}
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
