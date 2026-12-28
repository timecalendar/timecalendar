import DeleteOutlineRounded from "@mui/icons-material/DeleteOutlineRounded"
import Stack from "@mui/material/Stack"
import { useTranslation } from "react-i18next"
import type { SignOutList } from "@timecalendar/client-core/sync"
import { AppButton, SheetAnswers } from "@timecalendar/design/components"
import { reloadPage } from "../business/reloadPage"
import { useLosing } from "../business/useLosing"
import { useNews } from "../business/useNews"
import { useAccount } from "../data/accountContext"
import { LossWarning } from "./LossWarning"

const itemsOf = ({ waiting, refused, offered }: SignOutList) => [
  ...waiting,
  ...refused,
  ...offered,
]

/**
 * Whether `now` has an item that the student was not told of. The revision cannot
 * say it: each sync changes it, also when nothing else did.
 */
const hasUnshown = (now: SignOutList, shown: SignOutList) =>
  itemsOf(now).some(
    ({ kind, record }) =>
      !itemsOf(shown).some(
        (item) => item.kind === kind && item.record === record,
      ),
  )

/** The new version needs a reload, which empties a temporary session. */
export function ReloadQuestion({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation("account")
  const { client } = useAccount()
  const { loss, askedAgain, isRunning, retry, confirm } = useLosing(
    async () => {
      const own = await client.prepareSignOut()
      return { count: own.count, own }
    },
  )
  const news = useNews(askedAgain)
  const reload = confirm(async (shown) => {
    const own = await client.prepareSignOut()
    return hasUnshown(own, shown.own)
      ? { step: "ask", loss: { count: own.count, own } }
      : { step: "done" }
  }, reloadPage)
  // The dialog cuts what is above its content: room for the focus frame.
  return (
    <Stack spacing={4} sx={{ pt: "4px" }}>
      <LossWarning ref={news} loss={loss} />
      <SheetAnswers
        stacked
        cancel={
          <AppButton variant="text" onClick={onClose}>
            {t("cancel")}
          </AppButton>
        }
      >
        {!loss && !isRunning && (
          <AppButton onClick={retry}>{t("signOut.retry")}</AppButton>
        )}
        <AppButton
          color={loss?.count ? "error" : "primary"}
          variant={loss?.count ? "outlined" : "contained"}
          startIcon={loss?.count ? <DeleteOutlineRounded /> : undefined}
          loading={isRunning}
          disabled={!loss}
          onClick={reload}
        >
          {t("state.reload")}
        </AppButton>
      </SheetAnswers>
    </Stack>
  )
}
