import type { SyncState } from "@timecalendar/client-core/sync"
import { useTranslation } from "react-i18next"
import { hasUnsent, isSignedIn, isStopped, keepsNothing } from "./accountState"
import { momentOf } from "./moments"

/**
 * Where the data on screen is saved, in one line. Null when the line of a
 * browser without an account is still the true one.
 */
export function useStorageLine(state: SyncState): string | null {
  const { t, i18n } = useTranslation("account")
  const isUnsaved = keepsNothing(state)
  if (!isUnsaved && isStopped(state)) return t("storage.paused")
  if (hasUnsent(state)) {
    if (!isUnsaved) return t("storage.waiting")
    return t(
      "keeps" in state && state.keeps === "blocked"
        ? "storage.blocked"
        : "storage.waitingUnsaved",
    )
  }
  if (state.status === "signedOut") return null
  if (isUnsaved) return t("storage.temporary")
  if (!isSignedIn(state) || !state.lastSyncAt) return null
  const { isToday, time, date } = momentOf(state.lastSyncAt, i18n.language)
  return isToday
    ? t("storage.inAccount", { time })
    : t("storage.inAccountOn", { date, time })
}
