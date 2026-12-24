import { calendarEvents, db, sql, userCalendars } from "@/db"
import {
  replaceMarkedClasses,
  showMarksOfNewTimetable,
} from "@/features/class-marks/data"
import { replaceTimetable } from "@/features/event-checklists/data"

type CalendarEventInsert = typeof calendarEvents.$inferInsert
type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0]

// Async CRUD over the @/db seam — a module of functions, no class (R-2,
// mirroring user-calendars/repository.ts). Imports {db}, the table, and the
// query operators from @/db only; never drizzle-orm/expo-sqlite directly
// (lint-enforced). The pure mappers convert at the row↔domain boundary.
//
// CI proves the query shape + the transactional drop+replace against the mocked
// seam; real table materialization + on-disk atomicity are on-device (the inbox
// manual pass — there is no list-after-restart Maestro target this ship).

// SQLite caps the number of bound variables per statement (~999); chunk the bulk
// insert well under that. 15 columns × ~60 rows ≈ 900 binds, so 50 rows/chunk is
// a safe, simple bound that never trips the limit.
const INSERT_CHUNK_SIZE = 50

// Replace the ENTIRE calendar_events table with the synced set — the Flutter
// drop+replace strategy (`_store.drop()` then `addAll`). It takes ROWS (the
// verbatim insert shape from dtoToRow), NOT domain events: the live write must be
// byte-identical in fidelity to the Phase-09 importer's direct-row path, so the
// lossy domain projection never touches a write (ADR 021 / D1). It MUST be atomic:
// a crash mid-replace must never leave a half-empty table (a partial
// calendar_events would silently lose the user's timetable until the next
// successful sync). So the delete-all + the chunked bulk insert run inside ONE
// SYNCHRONOUS db.transaction — a non-async callback with `.run()` executors. The
// expo driver runs `begin → callback → commit` without ever awaiting, so a
// synchronous callback keeps every statement between begin and commit and the
// whole replace commits or none of it does. (An async callback would suspend at
// its first await, letting begin/commit bracket only the first statement while
// the rest ran in autocommit — the atomicity would be a lie, D3.) The chunking
// stays under SQLite's bound-variable limit; all chunks share the one transaction.
// A thrown transaction is a crash-worthy LOCAL write failure (the orchestrator
// records it through @/firebase — distinct from a recoverable fetch failure, ADR
// 021 / D6).
export async function replaceAll(rows: CalendarEventInsert[]): Promise<void> {
  db.transaction((tx) => {
    writeRows(tx, rows)
  })
  showMarksOfNewTimetable()
}

export interface SyncCommit {
  /** Rows actually written, after the calendar filter and the uid dedup. */
  written: number
}

/**
 * The sync's local commit: the drop+replace of `calendar_events`, restricted
 * to the calendars that still exist WHEN the transaction runs.
 *
 * The active calendars are re-read inside the same synchronous transaction, so
 * a calendar removed while the HTTP request was in flight never gets its events
 * written back: its rows are dropped, and when no calendar remains the table is
 * simply emptied.
 */
export async function commitSync(
  rows: readonly CalendarEventInsert[],
): Promise<SyncCommit> {
  const commit = db.transaction((tx) => {
    const active = new Set(
      tx
        .select({ id: userCalendars.id })
        .from(userCalendars)
        .all()
        .map((calendar) => calendar.id),
    )
    return {
      written: writeRows(
        tx,
        rows.filter((row) => active.has(row.userCalendarId)),
      ),
    }
  })
  // Before any screen reads the new classes: a hidden one never appears.
  showMarksOfNewTimetable()
  return commit
}

// Two calendars may carry the SAME iCal UID (two student groups sharing one
// lecture or a public holiday). `uid` is the table's primary key — and the key
// of event details, hidden events and checklists — so one row per uid is kept:
// the first occurrence, in the server's calendar order, which makes the result
// deterministic across syncs. Without it the batch insert fails with
// SQLITE_CONSTRAINT_PRIMARYKEY and the whole sync is lost, permanently.
export function dedupeByUid(
  rows: readonly CalendarEventInsert[],
): CalendarEventInsert[] {
  const seen = new Set<string>()
  const unique: CalendarEventInsert[] = []
  for (const row of rows) {
    // Trimmed, as `dtoToRow` stores it: a padded duplicate is the same event,
    // and a blank uid is no identity at all.
    const uid = row.uid.trim()
    if (uid.length === 0 || seen.has(uid)) continue
    seen.add(uid)
    unique.push(uid === row.uid ? row : { ...row, uid })
  }
  return unique
}

function writeRows(
  tx: Transaction,
  rows: readonly CalendarEventInsert[],
): number {
  return replaceTimetable(tx, () =>
    replaceMarkedClasses(tx, () => replaceRows(tx, dedupeByUid(rows))),
  )
}

function replaceRows(
  tx: Transaction,
  unique: readonly CalendarEventInsert[],
): number {
  // `1 = 1` keeps SQLite off its truncate optimization, which skips the update
  // hook the calendar window store listens to.
  tx.delete(calendarEvents)
    .where(sql`1 = 1`)
    .run()
  for (let i = 0; i < unique.length; i += INSERT_CHUNK_SIZE) {
    tx.insert(calendarEvents)
      .values(unique.slice(i, i + INSERT_CHUNK_SIZE))
      .run()
  }
  return unique.length
}
