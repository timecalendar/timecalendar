import { sql } from "drizzle-orm"

import {
  activityLogs,
  activityState,
  calendarEvents,
  checklistItems,
  classMarks,
  importedTexts,
  offeredTexts,
  personalEvents,
  setAsideCopies,
  setAsideRows,
  subjectOverrides,
  syncDifferences,
  syncDownload,
  syncDownloadRecords,
  syncQueue,
  syncState,
  syncUnknown,
  userCalendars,
} from "./schema"
import type { Writer } from "./write-records"

// The ONE backend-bound table list. The environment switch does not keep a second
// copy — switch.ts calls resetBackendDatabase(), which calls this — so a table
// added here is covered by the environment switch with nothing else to update.
// That matters: a table missed on this path leaves another environment's private
// schedule data on the device. reset.test.ts fails for a table that is neither
// here nor in its list of tables that stay.
//
// Order: the state of cloud sync first, so that nothing below can be read as the
// student's own deletions. Then cache-shaped tables, then identity and local user
// data. The Activity tables sit with calendar_events because they are the same
// kind of data — backend-bound and rebuildable by a refetch, not user-authored.
// subject_overrides is local user data keyed by the course titles of THIS
// environment's calendars, so it leaves with them (like personal_events).
const BACKEND_BOUND_TABLES = [
  syncState,
  syncQueue,
  syncUnknown,
  syncDownload,
  syncDownloadRecords,
  syncDifferences,
  offeredTexts,
  setAsideCopies,
  setAsideRows,
  checklistItems,
  activityLogs,
  activityState,
  calendarEvents,
  userCalendars,
  subjectOverrides,
  classMarks,
  importedTexts,
  personalEvents,
] as const

export function emptyEveryTable(tx: Pick<Writer, "delete">): void {
  for (const table of BACKEND_BOUND_TABLES)
    // `1 = 1`: a WHERE-less DELETE takes SQLite's truncate optimization, which
    // skips sqlite3_update_hook, so live queries and the table change listeners
    // would keep showing the wiped rows.
    tx.delete(table)
      .where(sql`1 = 1`)
      .run()
}
