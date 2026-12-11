import {
  createWorkspaceStore,
  type WorkspaceStore,
} from "@/modules/calendar/store/calendarStore"
import type { SavedCalendar, SyncedCalendar } from "@/modules/calendar/types"

export type SaveResult = {
  calendar: SavedCalendar
  /** The calendar was already in the workspace (now shown again). */
  existed: boolean
}

/**
 * Adds a shared calendar, with the events already loaded, to this browser's
 * workspace (`tc_web_workspace_v1`), so `/app` paints it at once. Throws a
 * user-facing error when the workspace is full (`MAX_CALENDARS`) or the browser
 * refuses to store it.
 */
export function saveSharedCalendar(
  synced: SyncedCalendar,
  syncedAt: string,
  createStore: () => WorkspaceStore = createWorkspaceStore,
): SaveResult {
  const { calendar: info } = synced
  const store = createStore()
  const existed = store
    .getSnapshot()
    .calendars.some((calendar) => calendar.token === info.token)
  const calendar = store.addCalendar({
    token: info.token,
    name: info.name,
    schoolId: info.schoolId,
    schoolName: info.schoolName,
  })
  store.applySyncResults([synced], syncedAt)

  // A blocked storage keeps the workspace in memory only: /app would not see it.
  const persisted = createStore()
    .getSnapshot()
    .calendars.some((saved) => saved.token === info.token)
  if (!persisted)
    throw new Error(
      "Ce navigateur bloque l’enregistrement local : impossible d’ajouter ce calendrier à votre espace.",
    )
  return { calendar, existed }
}
