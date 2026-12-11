import {
  useWorkspaceStore,
  type WorkspaceStoreApi,
} from "@/modules/calendar/store/calendarStore"
import {
  browserStorage,
  readStoredWorkspace,
  type StorageLike,
} from "@/modules/calendar/store/workspacePersistence"
import { WORKSPACE_STORAGE_KEY } from "@/modules/calendar/store/workspaceReducers"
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
  store: Pick<WorkspaceStoreApi, "getState" | "persist"> = useWorkspaceStore,
  storage: StorageLike | null = browserStorage(),
): SaveResult {
  const { calendar: info } = synced
  // Another tab may have changed the workspace since this page loaded.
  void store.persist.rehydrate()
  const { calendars, actions } = store.getState()
  const existed = calendars.some((calendar) => calendar.token === info.token)
  const calendar = actions.addCalendar({
    token: info.token,
    name: info.name,
    schoolId: info.schoolId,
    schoolName: info.schoolName,
  })
  actions.applySyncResults([synced], syncedAt)

  // A blocked storage keeps the workspace in memory only: a later visit to
  // /app would not see it.
  const persisted = readStoredWorkspace(
    storage,
    WORKSPACE_STORAGE_KEY,
  ).calendars.some((saved) => saved.token === info.token)
  if (!persisted)
    throw new Error(
      "Ce navigateur bloque l’enregistrement local : impossible d’ajouter ce calendrier à votre espace.",
    )
  return { calendar, existed }
}
