import { createContext, useContext } from "react"
import { CALENDAR_NAME_MAX_LENGTH } from "@timecalendar/client-core/limits"
import { cutText } from "../../business/cutText"
import type { ImportActions } from "../../business/saveSyncedCalendar"
import {
  type WorkspaceActions,
  workspaceActions,
} from "../../store/calendarStore"
import type { SavedCalendar } from "../../types"

export const ImportTargetContext = createContext<{
  /** The missing calendar that the dialog adds again; null for a new one. */
  replaced: SavedCalendar | null
  actions: Pick<WorkspaceActions, "addCalendar" | "replaceCalendar">
}>({ replaced: null, actions: workspaceActions })

/** How an import is saved: as a new calendar, or in the place of a missing one. */
export function useImportTarget() {
  const { replaced, actions: target } = useContext(ImportTargetContext)
  if (!replaced) return { replaced: null, actions: target }
  const actions: ImportActions = {
    addCalendar: (input, synced) =>
      target.replaceCalendar(replaced, input, synced),
  }
  return {
    replaced: {
      // The server's name is the one shown after a refresh.
      name: cutText(replaced.name, CALENDAR_NAME_MAX_LENGTH),
      // The same link read with the rules of another school gives other titles.
      schoolId: replaced.schoolId,
      schoolName: replaced.schoolName,
    },
    actions,
  }
}
