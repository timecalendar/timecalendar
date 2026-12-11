import type { WorkspaceActions } from "../store/calendarStore"
import { DEFAULT_CALENDAR_NAME } from "../store/workspaceReducers"
import type { SavedCalendar, SyncedCalendar } from "../types"

export type SavedCalendarFields = {
  name?: string
  color?: string
  schoolId?: string
  schoolName?: string
}

/**
 * Saves a created or shared calendar and its first events in the workspace.
 * Throws when the workspace is full.
 */
export function saveSyncedCalendar(
  actions: Pick<WorkspaceActions, "addCalendar" | "applySyncResults">,
  token: string,
  synced: readonly SyncedCalendar[],
  fields: SavedCalendarFields = {},
): { calendar: SavedCalendar; result: SyncedCalendar | null } {
  const result = synced.find((entry) => entry.calendar.token === token) ?? null
  const calendar = actions.addCalendar({
    token,
    name: fields.name || result?.calendar.name || DEFAULT_CALENDAR_NAME,
    color: fields.color,
    schoolId: fields.schoolId ?? result?.calendar.schoolId,
    schoolName: fields.schoolName ?? result?.calendar.schoolName,
  })
  if (result) actions.applySyncResults([result], new Date().toISOString())
  return { calendar, result }
}
