import type { NewCalendarInput, SavedCalendar, SyncedCalendar } from "../types"
import { addCalendar, applySyncResults } from "./workspaceEdits"
import { isLater, toSavedCalendars } from "./workspaceView"
import type { WorkspaceWork } from "./workspaceWriter"

// A calendar that the server no longer has. It stays here with its last
// classes, marked with the time of the refresh that said so.

const isAsRecent = (date: string, other: string | null | undefined) =>
  !other || isLater(date, other)

/**
 * Saves a refresh: the timetables that came back, and which calendars the
 * server no longer has. An answer older than what is saved changes nothing.
 */
export const applyRefresh =
  (
    found: readonly SyncedCalendar[],
    missing: readonly string[],
    syncedAt: string,
  ): WorkspaceWork<void> =>
  async (tx) => {
    const foundTokens = new Set(found.map(({ calendar }) => calendar.token))
    for (const row of await tx.all("calendars")) {
      if (!isAsRecent(syncedAt, row.missingAt)) continue
      if (foundTokens.has(row.token)) {
        if (row.missingAt)
          await tx.set("calendars", row.id, { missingAt: null })
      } else if (
        missing.includes(row.token) &&
        isAsRecent(syncedAt, row.lastSyncedAt)
      )
        await tx.set("calendars", row.id, { missingAt: syncedAt })
    }
    await applySyncResults(found, syncedAt)(tx)
  }

/**
 * Gives a calendar that was imported again to the one it replaces, which keeps
 * its id, colour and place. It is added when another tab removed the old one.
 */
export const replaceCalendar =
  (
    id: string,
    input: NewCalendarInput,
    synced?: { result: SyncedCalendar; syncedAt: string },
  ): WorkspaceWork<SavedCalendar> =>
  async (tx) => {
    const replaced = await tx.get("calendars", id)
    if (!replaced) return addCalendar(input, synced)(tx)
    // The last classes stay until the first ones of the new calendar.
    const timetable = await tx.get("timetables", replaced.token)
    await tx.forget("timetables", replaced.token)
    if (timetable)
      await tx.keep("timetables", { ...timetable, token: input.token })
    await tx.set("calendars", id, {
      token: input.token,
      visible: true,
      missingAt: null,
      ...(input.schoolId ? { schoolId: input.schoolId } : {}),
      ...(input.schoolName ? { schoolName: input.schoolName } : {}),
    })
    if (synced) await applySyncResults([synced.result], synced.syncedAt)(tx)
    return toSavedCalendars([(await tx.get("calendars", id))!])[0]!
  }
