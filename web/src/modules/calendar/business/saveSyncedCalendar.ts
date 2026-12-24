import type { workspaceActions } from "../store/calendarStore"
import { DEFAULT_CALENDAR_NAME } from "../store/workspaceDefaults"
import type { SavedCalendar, SyncedCalendar } from "../types"

/** Where an import is saved. `undo` is null when there is nothing to undo. */
export type ImportActions = {
  addCalendar: (
    ...args: Parameters<typeof workspaceActions.addCalendar>
  ) => Promise<{
    value: SavedCalendar
    undo: (() => Promise<void>) | null
  } | null>
}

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
  actions: ImportActions,
  token: string,
  synced: readonly SyncedCalendar[],
  fields: SavedCalendarFields = {},
): Promise<{
  calendar: SavedCalendar
  result: SyncedCalendar | null
  undo: (() => Promise<void>) | null
} | null> {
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
  return saved && { calendar: saved.value, result, undo: saved.undo }
}
