import { format } from "date-fns"
import { fr } from "date-fns/locale"
import type { TFunction } from "i18next"
import type { ToolbarSyncState } from "./types"

/** The sync button's label: in progress, failed, last sync time or idle. */
export function syncStatusLabel(
  sync: ToolbarSyncState,
  t: TFunction<"calendar">,
): string {
  if (sync.fetching) return t("syncStatus.fetching")
  if (sync.error) return t("syncStatus.error")
  if (sync.lastSyncedAt)
    return t("syncStatus.syncedAt", {
      time: format(new Date(sync.lastSyncedAt), "HH:mm", { locale: fr }),
    })
  return t("syncStatus.idle")
}
