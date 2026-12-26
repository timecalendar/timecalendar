import {
  calendarEvents,
  db,
  type DeviceWrite,
  inArray,
  notInArray,
  placeLearned,
  sql,
  type Transaction,
  userCalendars,
  writeDeviceData,
} from "@/db"
import {
  replaceMarkedClasses,
  showMarksOfNewTimetable,
} from "@/features/class-marks/data"
import { replaceTimetable } from "@/features/event-checklists/data"

type CalendarEventInsert = typeof calendarEvents.$inferInsert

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
  /**
   * The ids of the answer, without the calendars of the phone that kept their classes.
   * One that left the phone meanwhile stays here: an import that the account merged into
   * another calendar did not fail.
   */
  received: ReadonlySet<string>
}

/** What the server said of the calendars it was asked for. */
export interface SyncAnswer {
  /** The ids of the calendars whose classes came. The others keep theirs. */
  received: ReadonlySet<string>
  /** The tokens of the calendars that the server has, and of those it has not. */
  found: ReadonlySet<string>
  missing: ReadonlySet<string>
}

/** Marks the calendars that the server no longer has, with the date of the first time. */
function saveMissing(
  tx: Transaction,
  held: readonly {
    id: string
    token: string
    unavailableSince: string | null
  }[],
  { found, missing }: SyncAnswer,
): void {
  const now = new Date().toISOString()
  writeDeviceData(
    held.flatMap(({ id, token, unavailableSince }): DeviceWrite[] => {
      const isNews =
        unavailableSince === null ? missing.has(token) : found.has(token)
      return isNews
        ? [
            {
              do: "describeCalendar",
              calendarId: id,
              unavailableSince: unavailableSince === null ? now : null,
            },
          ]
        : []
    }),
    { tx },
  )
}

/**
 * The classes that the student sees through these calendars, each with its calendar.
 * They stay there when another calendar comes with one of them, which only brings its
 * newest content. Else it would leave the screen when that one is hidden, and the phone
 * when that one no longer has it.
 */
const readClassesShownBy = (
  tx: Transaction,
  calendars: readonly { id: string; visible: boolean }[],
): ReadonlyMap<string, string> => {
  const shown = calendars.flatMap(({ id, visible }) => (visible ? [id] : []))
  if (shown.length === 0) return new Map()
  const rows = tx
    .select({
      uid: calendarEvents.uid,
      userCalendarId: calendarEvents.userCalendarId,
    })
    .from(calendarEvents)
    .where(inArray(calendarEvents.userCalendarId, shown))
    .all()
  return new Map(rows.map(({ uid, userCalendarId }) => [uid, userCalendarId]))
}

/**
 * The sync's local commit. The classes of the calendars that came back replace those
 * of the phone, and every other calendar keeps its own: no answer can empty a calendar
 * that is not in it. Without `answer`, the rows are the whole timetable.
 *
 * The calendars held are read again inside the same synchronous transaction, so one
 * removed or added again during the request never gets the classes of before: they are
 * dropped, and when no calendar remains the table is simply emptied. One whose link was
 * forgotten or replaced meanwhile keeps its classes: without a link, no later refresh
 * could bring them back.
 */
export async function commitSync(
  rows: readonly CalendarEventInsert[],
  answer?: SyncAnswer,
): Promise<SyncCommit> {
  const commit = db.transaction((tx) => {
    placeLearned(tx)
    const held = tx
      .select({
        id: userCalendars.id,
        token: userCalendars.token,
        unavailableSince: userCalendars.unavailableSince,
        visible: userCalendars.visible,
      })
      .from(userCalendars)
      .all()
    const replaced = new Set(
      held.flatMap(({ id, token }) =>
        !answer || (answer.received.has(id) && answer.found.has(token))
          ? [id]
          : [],
      ),
    )
    const kept = held.filter(({ id }) => !replaced.has(id))
    const keptIds = new Set(kept.map(({ id }) => id))
    if (answer) saveMissing(tx, held, answer)
    const shownClasses = readClassesShownBy(tx, kept)
    return {
      written: writeRows(
        tx,
        rows.flatMap((row) => {
          if (!replaced.has(row.userCalendarId)) return []
          const userCalendarId = shownClasses.get(row.uid) ?? row.userCalendarId
          return [{ ...row, userCalendarId }]
        }),
        [...keptIds],
      ),
      received: answer
        ? new Set([...answer.received].filter((id) => !keptIds.has(id)))
        : replaced,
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
  keptCalendars: readonly string[] = [],
): number {
  return replaceTimetable(tx, () =>
    replaceMarkedClasses(tx, () =>
      replaceRows(tx, dedupeByUid(rows), keptCalendars),
    ),
  )
}

function replaceRows(
  tx: Transaction,
  unique: readonly CalendarEventInsert[],
  keptCalendars: readonly string[],
): number {
  tx.delete(calendarEvents)
    .where(
      keptCalendars.length > 0
        ? notInArray(calendarEvents.userCalendarId, [...keptCalendars])
        : // `1 = 1` keeps SQLite off its truncate optimization, which skips the
          // update hook the calendar window store listens to.
          sql`1 = 1`,
    )
    .run()
  for (let i = 0; i < unique.length; i += INSERT_CHUNK_SIZE) {
    const chunk = unique.slice(i, i + INSERT_CHUNK_SIZE)
    // A class that a kept calendar shares with one that came: the new content wins.
    if (keptCalendars.length > 0)
      tx.delete(calendarEvents)
        .where(
          inArray(
            calendarEvents.uid,
            chunk.map(({ uid }) => uid),
          ),
        )
        .run()
    tx.insert(calendarEvents).values(chunk).run()
  }
  return unique.length
}
