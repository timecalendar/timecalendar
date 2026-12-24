import Stack from "@mui/material/Stack"
import { useTranslation } from "react-i18next"
import { AppButton } from "@timecalendar/design/components"
import { reloadPage } from "../business/reloadPage"
import { useLosing } from "../business/useLosing"
import { useNews } from "../business/useNews"
import { useAccount } from "../data/accountContext"
import { LossWarning } from "./LossWarning"

/** The new version needs a reload, which empties a temporary session. */
export function ReloadQuestion({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation("account")
  const { client } = useAccount()
  const { loss, askedAgain, isRunning, read, confirm } = useLosing(async () => {
    const own = await client.prepareSignOut()
    return { count: own.count, own }
  })
  const news = useNews(askedAgain)
  const reload = confirm(async ({ own: { revision } }) => {
    const own = await client.prepareSignOut()
    return own.count === 0 || own.revision === revision
      ? { step: "done" }
      : { step: "ask", loss: { count: own.count, own } }
  }, reloadPage)
  // The dialog cuts what is above its content: room for the focus frame.
  return (
    <Stack spacing={4} sx={{ pt: "4px" }}>
      <LossWarning ref={news} loss={loss} />
      <Stack spacing={2}>
        {!loss && !isRunning && (
          <AppButton onClick={read}>{t("signOut.retry")}</AppButton>
        )}
        <AppButton
          color={loss?.count ? "error" : "primary"}
          variant={loss?.count ? "outlined" : "contained"}
          loading={isRunning}
          disabled={!loss}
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
