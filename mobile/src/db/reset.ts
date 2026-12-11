export interface BackendResetDatabase {
  transaction(callback: (tx: BackendResetTransaction) => void): unknown
}

export interface BackendResetTransaction {
  delete(table: unknown): { where(condition: unknown): { run(): unknown } }
}

export interface BackendResetTables {
  checklistItems: unknown
  activityLogs: unknown
  activityState: unknown
  calendarEvents: unknown
  userCalendars: unknown
  subjectOverrides: unknown
  personalEvents: unknown
}

// The ONE backend-bound table list. The environment switch does not keep a second
// copy — switch.ts calls resetBackendDatabase(), which calls this — so a table
// added here is covered by the environment switch with nothing else to update.
// That matters: a table missed on this path leaves another environment's private
// schedule data on the device.
//
// Order: cache-shaped tables first, then identity and local user data. The
// Activity tables sit with calendar_events because they are the same kind of data
// — backend-bound and rebuildable by a refetch, not user-authored.
// subject_overrides is local user data keyed by the course titles of THIS
// environment's calendars, so it leaves with them (like personal_events).
//
// `everyRow` is `sql\`1 = 1\``: a WHERE-less DELETE takes SQLite's truncate
// optimization, which skips sqlite3_update_hook, so live queries and the table
// change listeners would keep showing the wiped rows.
export function resetBackendDatabaseWith(
  database: BackendResetDatabase,
  tables: BackendResetTables,
  everyRow: unknown,
): void {
  database.transaction((tx) => {
    for (const table of [
      tables.checklistItems,
      tables.activityLogs,
      tables.activityState,
      tables.calendarEvents,
      tables.userCalendars,
      tables.subjectOverrides,
      tables.personalEvents,
    ])
      tx.delete(table).where(everyRow).run()
  })
}
