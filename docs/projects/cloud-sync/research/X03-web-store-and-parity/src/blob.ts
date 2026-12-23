// the REAL shipped store, read from the reference checkout, unmodified
import { useWorkspaceStore } from "../../../../../../web/src/modules/calendar/store/calendarStore"
import { WORKSPACE_STORAGE_KEY } from "../../../../../../web/src/modules/calendar/store/workspaceReducers"
const KEY = WORKSPACE_STORAGE_KEY
// same listener as useWorkspaceTabSync, without React
if (!location.search.includes("nosync")) {
  void useWorkspaceStore.persist.rehydrate()
  window.addEventListener("storage", (e) => { if (e.key === KEY) void useWorkspaceStore.persist.rehydrate() })
}
Object.assign(window, { KEY, store: useWorkspaceStore, ready: true })
