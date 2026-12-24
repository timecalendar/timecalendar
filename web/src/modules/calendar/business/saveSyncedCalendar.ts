import type { workspaceActions } from "../store/calendarStore"
import { DEFAULT_CALENDAR_NAME } from "../store/workspaceDefaults"
import type { SavedCalendar, SyncedCalendar } from "../types"

export type SavedCalendarFields = {
  name?: string
  color?: string
  schoolId?: string
  schoolName?: string
}

/**
 * Saves a created calendar with its first events in the workspace; null when
 * the browser could not save it. Rejects when the workspace is full.
 */
export async function saveSyncedCalendar(
  actions: Pick<typeof workspaceActions, "addCalendar">,
  token: string,
  synced: readonly SyncedCalendar[],
  fields: SavedCalendarFields = {},
): Promise<{ calendar: SavedCalendar; result: SyncedCalendar | null } | null> {
  const result = synced.find((entry) => entry.calendar.token === token) ?? null
  const saved = await actions.addCalendar(
    {
      token,
      name: fields.name || result?.calendar.name || DEFAULT_CALENDAR_NAME,
      color: fields.color,
      schoolId: fields.schoolId ?? result?.calendar.schoolId,
      schoolName: fields.schoolName ?? result?.calendar.schoolName,
    },
    result ? { result, syncedAt: new Date().toISOString() } : undefined,
  )
  return saved && { calendar: saved.value, result }
}
