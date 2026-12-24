import Stack from "@mui/material/Stack"
import { useTranslation } from "react-i18next"
import { AppButton } from "@timecalendar/design/components"
import { reloadPage } from "../business/reloadPage"
import { useLosing } from "../business/useLosing"
import { useAccount } from "../data/accountContext"
import { LossWarning } from "./LossWarning"

/** The new version needs a reload, which empties a temporary session. */
export function ReloadQuestion({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation("account")
  const { client } = useAccount()
  const losing = useLosing()
  const { list, isRunning, read, confirm } = losing
  const reload = confirm(async ({ revision }) => {
    const now = await client.prepareSignOut()
    return now.count === 0 || now.revision === revision
      ? { step: "done" }
      : { step: "ask", list: now }
  }, reloadPage)
  // The dialog cuts what is above its content: room for the focus frame.
  return (
    <Stack spacing={4} sx={{ pt: "4px" }}>
      <LossWarning losing={losing} />
      <Stack spacing={2}>
        {!list && !isRunning && (
          <AppButton onClick={read}>{t("signOut.retry")}</AppButton>
        )}
        <AppButton
          color={list?.count ? "error" : "primary"}
          variant={list?.count ? "outlined" : "contained"}
          loading={isRunning}
          disabled={!list}
          onClick={reload}
        >
          {t("state.reload")}
        </AppButton>
        <AppButton variant="text" onClick={onClose}>
          {t("cancel")}
        </AppButton>
      </Stack>
    </Stack>
  )
}
