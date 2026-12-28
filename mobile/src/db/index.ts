import type { SyncOperation } from "@timecalendar/client-core/sync"
import { queueEdit } from "@timecalendar/client-core/sync/engine"
import {
  and,
  asc,
  desc,
  eq,
  gt,
  gte,
  inArray,
  isNotNull,
  isNull,
  lt,
  notInArray,
  or,
  sql,
} from "drizzle-orm"
import { drizzle } from "drizzle-orm/expo-sqlite"
import { openDatabaseSync } from "expo-sqlite"

import { createMigrationRepository } from "./legacy-migration"
import { useLiveQuery } from "./live-query"
import { subscribeToTableChanges, trackTableChanges } from "./table-changes"
import type { WriteOptions } from "./write-records"
import { createWriters } from "./writers"

// Thin seam over expo-sqlite + Drizzle — the single place the app opens the
// database and constructs Drizzle, so the backend stays swappable and feature
// code imports @/db, never expo-sqlite / drizzle-orm directly (lint-enforced,
// see oxlint.config.mts). One module-scoped handle + Drizzle instance.

// enableChangeListener is REQUIRED for the seam's useLiveQuery (./live-query) to
// update reactively: it subscribes via expo-sqlite's addDatabaseChangeListener,
// which only emits when the database is opened with change listening on. Without
// it a list built on useLiveQuery never re-renders after an insert/delete in the
// same session (it only reflects the DB on remount) — the personal-events list
// would silently miss a just-created event.
const expoDb = openDatabaseSync("timecalendar.db", {
  enableChangeListener: true,
})

// The migration engine, the sync and the live queries share this one file:
// wait out a short lock instead of failing a write with SQLITE_BUSY.
expoDb.execSync("PRAGMA busy_timeout = 5000;")

export const db = drizzle(expoDb)
export const legacyMigrationRepository = createMigrationRepository(
  expoDb,
  (task) => db.transaction(task),
)

// Every edit of the student goes through `writeStudentEdits`, and everything else
// that writes the same data through `writeDeviceData`. The paths that use neither
// yet are listed in write-paths.json. `syncStorage` is what the sync engine reads
// and writes. With an account, `queueEdit` records each edit in the same
// transaction: check-release.js lets no build and no update leave without it.
const writers = createWriters(db, queueEdit)
export const {
  writeStudentEdits,
  writeDeviceData,
  readRecord,
  syncStorage,
  placeLearned,
  placeLearnedFields,
} = writers

/**
 * What the sync engine decided, in order and in one transaction: all of it, or
 * nothing. The storage of the engine compares its revision in the same one.
 */
export function writeSyncOperations(
  operations: readonly SyncOperation[],
  { tx, now = new Date() }: WriteOptions = {},
): void {
  ;(tx ?? db).transaction((open) =>
    writers.writeOperations(open, operations, now),
  )
}

export function resetBackendDatabase(): void {
  writeDeviceData([{ do: "empty" }])
}

/**
 * The student removed the data of this phone. SQLite then refuses every write,
 * whoever makes it, until the app restarts and opens the database again: work that
 * started before finds no way in.
 */
export function emptyAndCloseDatabase(): void {
  // A second attempt finds it closed.
  expoDb.execSync("PRAGMA query_only = OFF;")
  endLegacyImport()
  resetBackendDatabase()
  expoDb.execSync("PRAGMA query_only = ON;")
}

/**
 * A row that was deleted stays readable in the file, and so does each text that an edit
 * replaced, however old. This writes the file again with only the rows of today:
 * `secure_delete` would clean what is deleted from now on, not the edits of before. It
 * throws when it cannot, and the database is then as it was.
 */
export function rebuildDatabaseFile(): void {
  const mode = expoDb.getFirstSync<{ query_only: number }>("PRAGMA query_only;")
  expoDb.execSync("PRAGMA query_only = OFF;")
  try {
    expoDb.execSync("VACUUM;")
    // With a WAL, the old pages stay in the file until this. Without one it does nothing.
    const checkpoint = expoDb.getFirstSync<{ busy: number }>(
      "PRAGMA wal_checkpoint(TRUNCATE);",
    )
    if (checkpoint?.busy) throw new Error("Someone else reads the database")
  } finally {
    if (mode?.query_only) expoDb.execSync("PRAGMA query_only = ON;")
  }
}

/**
 * The next start reports no preference as lost by the import. And one that was to be
 * tried again never brings the data back, even if the file of the old app stays.
 */
function endLegacyImport(): void {
  let run: ReturnType<typeof legacyMigrationRepository.getRun>
  try {
    run = legacyMigrationRepository.getRun()
  } catch {
    // One that cannot be read imports nothing, and is no reason to keep the data.
    return
  }
  if (!run || run.progress.integrityReportId) return
  legacyMigrationRepository.saveRun({
    ...run,
    ...(run.state === "IN_PROGRESS" && {
      state: "SETTLED_FAILED",
      outcome: "failed",
      completedAt: new Date().toISOString(),
    }),
    progress: { ...run.progress, integrityReportId: "data-removed" },
  })
}

// Re-export only the query surface a feature consumer needs (the encoded form of
// "the feature never imports drizzle-orm"): the operators the repositories build
// queries with (from drizzle-orm), and the seam-owned coalescing reactive read
// (./live-query — a drop-in for drizzle's useLiveQuery that collapses per-row
// change bursts into a single re-query). Re-export ONLY what a consumer needs
// (R-2), not all of drizzle-orm — each operator below is here because a
// repository read or write uses it: `eq` for by-uid reads/writes and the
// activity_state singleton,
// `asc` for the event-checklists ordered read (ADR 024), `desc` for the Activity
// newest-first read, `lt` for its one-year age cutoff, `notInArray` for its
// ownership prune, `inArray` for the event-checklist progress UID-set read, and
// `isNull` and `isNotNull` for the subject rows that hold marks, and
// `sql` for that read's unconditional always-false empty-set predicate and the
// full-table DELETEs' `1 = 1` (see reset.ts).
// `subscribeToTableChanges` is the coalesced change signal for a store that
// owns its reads (the calendar window store) instead of one live query per range,
// and `trackTableChanges` tells whether such a read is still true.
export {
  and,
  asc,
  desc,
  eq,
  gt,
  gte,
  inArray,
  isNotNull,
  isNull,
  lt,
  notInArray,
  or,
  sql,
  subscribeToTableChanges,
  trackTableChanges,
  useLiveQuery,
}

// Feature code imports the tables from @/db too, so the schema's
// drizzle-orm/sqlite-core import stays inside the seam dir.
export {
  activityLogs,
  activityState,
  calendarEvents,
  checklistItems,
  classMarks,
  dateMarks,
  importedTexts,
  offeredTexts,
  personalEvents,
  setAsideRows,
  subjectOverrides,
  syncDownloadRecords,
  syncQueue,
  syncState,
  syncUnknown,
  userCalendars,
} from "./schema"

export type {
  CalendarOnServer,
  ExamMark,
  ItemKind,
  RecordDetails,
  RecordFields,
  RecordKind,
  SavedClass,
  TaskOwner,
} from "./record-kinds"
export {
  eventOfPartOf,
  ID_PADDING,
  readFields,
  readJsonObject,
  readTaskOwner,
  trimmedId,
} from "./record-kinds"
export { getTaskOrder, setTaskOrder, type TaskOrder } from "./task-order-source"
export type {
  DeviceWrite,
  EditOptions,
  StudentEdit,
  Transaction,
  WriteOptions,
  WriteResult,
} from "./write-records"

// The seam's single uid generator for device-local record identities (D2/D7/ADR
// 024 folded into one) — feature code makes ids through @/db, never expo-crypto.
export { newId } from "./id"

// The four pure row↔domain mapper primitives (TEXT-ISO dates + null↔undefined
// passthroughs) the feature data mappers share — see mappers.ts.
export { dateToIso, isoToDate, nullToUndef, undefToNull } from "./mappers"

export {
  type CalendarClassRow,
  classColumns,
  classSourceColumns,
  classEventId,
  preferredClass,
} from "./class-rows"
