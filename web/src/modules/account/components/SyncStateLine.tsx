import CloudDoneRounded from "@mui/icons-material/CloudDoneRounded"
import CloudOffRounded from "@mui/icons-material/CloudOffRounded"
import SyncProblemRounded from "@mui/icons-material/SyncProblemRounded"
import SyncRounded from "@mui/icons-material/SyncRounded"
import SystemUpdateAltRounded from "@mui/icons-material/SystemUpdateAltRounded"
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
import { StateHeroUI } from "./StateHeroUI"

export type SyncStateLineProps = {
  /** The two others have a panel of their own. */
  state: Exclude<SignedInState, { status: "sessionEnded" | "notStarted" }>
  onViewRefused: () => void
  /** Asks first, when a reload would lose edits or texts still offered. */
  onAskReload: () => void
}

/** The state of the sync: is my work safe, do I have to do something? */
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
      const last = state.lastSyncAt && momentOf(state.lastSyncAt, i18n.language)
      return (
        <StateHeroUI
          icon={<CloudDoneRounded />}
          tone="success"
          title={t("state.upToDateTitle")}
          text={
            last &&
            t(last.isToday ? "state.upToDate" : "state.upToDateOn", {
              date: last.date,
              time: last.time,
            })
          }
        />
      )
    }
    case "waiting":
      return (
        <StateHeroUI
          icon={<SyncRounded />}
          tone="accent"
          title={t("state.waitingTitle", { count: state.waiting })}
          text={t(isUnsaved ? "state.waitingUnsaved" : "state.waiting")}
        />
      )
    case "offline":
    case "paused":
      return (
        <StateHeroUI
          icon={
            state.status === "offline" ? (
              <CloudOffRounded />
            ) : (
              <SyncProblemRounded />
            )
          }
          tone="warning"
          title={t(`state.${state.status}Title`)}
          text={t(`state.${state.status}${isUnsaved ? "Unsaved" : ""}`)}
        />
      )
    case "updateRequired":
      return (
        <StateHeroUI
          icon={<SystemUpdateAltRounded />}
          tone="warning"
          title={t("state.updateRequiredTitle")}
          text={t(
            isUnsaved ? "state.updateRequiredUnsaved" : "state.updateRequired",
          )}
          action={
            <AppButton
              onClick={mustAsk ? onAskReload : () => void reloadPage()}
            >
              {t("state.reload")}
            </AppButton>
          }
        />
      )
    case "itemsRefused":
      return (
        <StateHeroUI
          icon={<SyncProblemRounded />}
          tone="warning"
          title={t(refusedTitle(refused), { count: state.refused })}
          text={t("state.restSynced")}
          action={
            <AppButton onClick={onViewRefused}>{t("state.view")}</AppButton>
          }
        />
      )
  }
}
