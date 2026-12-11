import { format } from "date-fns"
import { fr } from "date-fns/locale"
import type { ToolbarSyncState } from "./types"

/** The sync button's label: in progress, failed, last sync time or idle. */
export function syncStatusLabel(sync: ToolbarSyncState): string {
  if (sync.fetching) return "Synchronisation…"
  if (sync.error) return "Synchronisation échouée — cliquez pour réessayer"
  if (sync.lastSyncedAt)
    return `Synchronisé à ${format(new Date(sync.lastSyncedAt), "HH:mm", { locale: fr })}`
  return "Synchroniser"
}
