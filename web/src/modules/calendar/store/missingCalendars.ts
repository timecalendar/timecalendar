import type { NewCalendarInput, SavedCalendar, SyncedCalendar } from "../types"
import {
  missingSince,
  newsOf,
  type Refresh,
  type Verdicts,
  verdictsOf,
} from "./missingAt"
import {
  addCalendar,
  applySyncResults,
  CalendarChangedError,
} from "./workspaceEdits"
import type { CalendarRow } from "./workspaceRows"
import {
  type EventCache,
  mergeTimetables,
  toSavedCalendars,
} from "./workspaceView"
import type { WorkspaceWork } from "./workspaceWriter"

// A calendar that the server no longer has. It stays here with its last
// classes, marked with the time of the refresh that said so.

/** What this page knows and a full storage did not save. */
type Held = { eventCache: EventCache; verdicts: Verdicts }
const NOTHING_HELD: Held = { eventCache: {}, verdicts: {} }

/**
 * Saves a refresh: the timetables that came back, and which calendars the
 * server no longer has. An answer older than what is saved changes nothing.
 * Resolves to the timetables that were not too old.
 */
export const applyRefresh =
  (refresh: Refresh): WorkspaceWork<SyncedCalendar[]> =>
  async (tx) => {
    const calendars = await tx.all("calendars")
    const verdicts = verdictsOf(refresh)
    const news = newsOf(refresh, calendars)
    for (const row of calendars) {
      const missingAt = missingSince(row, verdicts)
      if (missingAt !== (row.missingAt ?? null))
        await tx.set("calendars", row.id, { missingAt })
    }
    await applySyncResults(news, refresh.syncedAt)(tx)
    return news
  }

/**
 * Gives a calendar that was imported again to the one it replaces, which keeps
 * its id, colour and place. `seen` is the one that the student saw: rejects with
 * `CalendarChangedError` when it is no longer that one, or no longer missing. It
 * is added when it was removed meanwhile.
 *
 * Resolves with the work that brings the old one back; null when it was added.
 */
export const replaceCalendar =
  (
    seen: Pick<SavedCalendar, "id" | "token">,
    input: NewCalendarInput,
    synced?: { result: SyncedCalendar; syncedAt: string },
    held: Held = NOTHING_HELD,
  ): WorkspaceWork<{
    calendar: SavedCalendar
    undo: WorkspaceWork<void> | null
  }> =>
  async (tx) => {
    const replaced = await tx.get("calendars", seen.id)
    if (!replaced)
      return { calendar: await addCalendar(input, synced)(tx), undo: null }
    const missingAt = missingSince(replaced, held.verdicts)
    if (replaced.token !== seen.token || !missingAt)
      throw new CalendarChangedError(!missingAt)

    const saved = await tx.get("timetables", replaced.token)
    const timetable = mergeTimetables(saved ? [saved] : [], held.eventCache, [
      replaced,
    ])[replaced.token]
    // The last classes stay until the first ones of the new calendar.
    await tx.forget("timetables", replaced.token)
    if (timetable)
      await tx.keep("timetables", { ...timetable, token: input.token })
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
      undo: putBack({ ...replaced, missingAt }, input.token, timetable),
    }
  }

/**
 * Brings a replaced calendar back with its classes, which the server cannot send
 * again. The refreshes of the new one changed fields too: they all go back. What
 * the student changed since stays, and nothing happens once the new one is gone.
 */
const putBack =
  (
    replaced: CalendarRow,
    newToken: string,
    timetable: EventCache[string] | undefined,
  ): WorkspaceWork<void> =>
  async (tx) => {
    const { id, token, name, visible, missingAt } = replaced
    const row = await tx.get("calendars", id)
    if (row?.token !== newToken) return
    await tx.forget("timetables", newToken)
    if (timetable) await tx.keep("timetables", { ...timetable, token })
    await tx.set("calendars", id, {
      token,
      // The server gives the name, except in an account.
      ...(tx.isAccount ? {} : { name }),
      missingAt,
      visible: visible && row.visible,
      lastSyncedAt: replaced.lastSyncedAt,
      schoolId: replaced.schoolId,
      schoolName: replaced.schoolName,
    })
  }
