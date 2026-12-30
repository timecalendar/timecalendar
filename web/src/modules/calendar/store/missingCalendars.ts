import type { NewCalendarInput, SavedCalendar, SyncedCalendar } from "../types"
import { newsOf, type Refresh, saveMissing, verdictsOf } from "./missingAt"
import {
  addCalendar,
  applySyncResults,
  CalendarChangedError,
} from "./workspaceEdits"
import type { CalendarRow } from "./workspaceRows"
import {
  type EventCache,
  isLater,
  mergeTimetables,
  toSavedCalendars,
} from "./workspaceView"
import type { WorkspaceWork } from "./workspaceWriter"

// A calendar that the server no longer has. It stays here with its last
// classes, marked with the time of the refresh that said so.

/**
 * Saves a refresh: the timetables that came back, and which calendars the
 * server no longer has. An answer older than what is saved changes nothing.
 * Resolves to the timetables that were not too old and whether every calendar
 * and missing verdict in `refresh` was applied to the workspace.
 */
export const applyRefresh =
  (
    refresh: Refresh,
  ): WorkspaceWork<{ news: SyncedCalendar[]; applied: boolean }> =>
  async (tx) => {
    const calendars = await tx.all("calendars")
    const news = newsOf(refresh, calendars)
    const rejectedMissing = refresh.missing.some((token) => {
      const row = calendars.find((calendar) => calendar.token === token)
      return (
        !row ||
        (row.lastSyncedAt !== undefined &&
          !isLater(refresh.syncedAt, row.lastSyncedAt))
      )
    })
    await saveMissing(verdictsOf(refresh))(tx)
    const appliedTokens = await applySyncResults(news, refresh.syncedAt)(tx)
    const applied =
      !rejectedMissing &&
      news.length === refresh.calendars.length &&
      appliedTokens.length === refresh.calendars.length
    return { news, applied }
  }

/**
 * Gives a calendar that was imported again to the one it replaces, which keeps
 * its id, colour and place. `seen` is the one that the student saw: rejects with
 * `CalendarChangedError` when it is no longer that one, or no longer missing. It
 * is added when it was removed meanwhile. `held` are the timetables of this page,
 * which a full storage did not save.
 *
 * Resolves with the work that brings the old one back; null when it was added,
 * and in an account, whose other devices already have the new one.
 */
export const replaceCalendar =
  (
    seen: Pick<SavedCalendar, "id" | "token">,
    input: NewCalendarInput,
    synced?: { result: SyncedCalendar; syncedAt: string },
    held: EventCache = {},
  ): WorkspaceWork<{
    calendar: SavedCalendar
    undo: WorkspaceWork<void> | null
  }> =>
  async (tx) => {
    const replaced = await tx.get("calendars", seen.id)
    if (!replaced)
      return { calendar: await addCalendar(input, synced)(tx), undo: null }
    if (replaced.token !== seen.token || !replaced.missingAt)
      throw new CalendarChangedError(!replaced.missingAt)

    const saved = await tx.get("timetables", replaced.token)
    const timetable = mergeTimetables(saved ? [saved] : [], held, [replaced])[
      replaced.token
    ]
    // The last classes stay until the first ones of the new calendar.
    await tx.forget("timetables", replaced.token)
    if (timetable)
      await tx.keep("timetables", {
        ...timetable,
        token: input.token,
        ofReplaced: true,
      })
    await tx.set("calendars", seen.id, {
      token: input.token,
      visible: true,
      missingAt: null,
      ...(input.schoolId ? { schoolId: input.schoolId } : {}),
      ...(input.schoolName ? { schoolName: input.schoolName } : {}),
    })
    if (synced) await applySyncResults([synced.result], synced.syncedAt)(tx)
    return {
      calendar: toSavedCalendars([(await tx.get("calendars", seen.id))!])[0]!,
      undo: tx.isAccount ? null : putBack(replaced, input.token, timetable),
    }
  }

/**
 * Brings a replaced calendar back with its classes, which the server cannot send
 * again. The refreshes of the new one changed fields too: they all go back. What
 * the student changed since stays, and nothing happens once the new one is gone,
 * or was given to an account.
 */
const putBack =
  (
    replaced: CalendarRow,
    newToken: string,
    timetable: EventCache[string] | undefined,
  ): WorkspaceWork<void> =>
  async (tx) => {
    if (tx.isAccount) return
    const { id, token, name, visible, missingAt } = replaced
    const row = await tx.get("calendars", id)
    if (row?.token !== newToken) return
    await tx.forget("timetables", newToken)
    if (timetable) await tx.keep("timetables", { ...timetable, token })
    await tx.set("calendars", id, {
      token,
      name,
      missingAt,
      visible: visible && row.visible,
      lastSyncedAt: replaced.lastSyncedAt,
      schoolId: replaced.schoolId,
      schoolName: replaced.schoolName,
    })
  }
