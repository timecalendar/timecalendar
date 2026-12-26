import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import type { SignedInState } from "@timecalendar/client-core/sync"
import { useTranslation } from "react-i18next"
import { AppButton } from "@timecalendar/design/components"
import { keepsNothing, wouldLoseEdits } from "../business/accountState"
import { momentOf } from "../business/moments"
import { reloadPage } from "../business/reloadPage"
import { refusedTitle } from "../business/refusedItems"
import {
  readOffers,
  readRefused,
  useClientList,
} from "../business/useClientList"

export type SyncStateLineProps = {
  /** The two others have a panel of their own. */
  state: Exclude<SignedInState, { status: "sessionEnded" | "notStarted" }>
  onViewRefused: () => void
  /** Asks first, when a reload would lose edits or texts still offered. */
  onAskReload: () => void
}

/** The one line about the sync: is my work safe, do I have to do something? */
export function SyncStateLine({
  state,
  onViewRefused,
  onAskReload,
}: SyncStateLineProps) {
  const { t, i18n } = useTranslation("account")
  const isUnsaved = keepsNothing(state)
  const offers = useClientList(readOffers)
  const refused = useClientList(readRefused)
  const mustAsk = wouldLoseEdits(state) || (isUnsaved && offers.length > 0)

  switch (state.status) {
    case "upToDate": {
      if (!state.lastSyncAt) return null
      const { isToday, time, date } = momentOf(state.lastSyncAt, i18n.language)
      return (
        <Typography role="status">
          {isToday
            ? t("state.upToDate", { time })
            : t("state.upToDateOn", { date, time })}
        </Typography>
      )
    }
    case "waiting":
      return (
        <Typography role="status">
          {t(isUnsaved ? "state.waitingUnsaved" : "state.waiting", {
            count: state.waiting,
          })}
        </Typography>
      )
    case "offline":
    case "paused":
      return (
        <Typography role="status">
          {t(`state.${state.status}${isUnsaved ? "Unsaved" : ""}`)}
        </Typography>
      )
    case "updateRequired":
      return (
        <Stack spacing={3} sx={{ alignItems: "flex-start" }}>
          <Typography role="status">
            {t(
              isUnsaved
                ? "state.updateRequiredUnsaved"
                : "state.updateRequired",
            )}
          </Typography>
          <AppButton onClick={mustAsk ? onAskReload : () => void reloadPage()}>
            {t("state.reload")}
          </AppButton>
        </Stack>
      )
    case "itemsRefused":
      return (
        <Stack spacing={1} sx={{ alignItems: "flex-start" }}>
          <Typography role="status">
            {t(refusedTitle(refused), { count: state.refused })}
          </Typography>
          <AppButton variant="text" onClick={onViewRefused}>
            {t("state.view")}
          </AppButton>
        </Stack>
      )
  }
}
