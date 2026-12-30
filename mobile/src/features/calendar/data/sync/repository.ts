import { getClassMarkKey } from "@timecalendar/client-core/classes"

import {
  calendarEvents,
  db,
  type DeviceWrite,
  inArray,
  asc,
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
// insert well under that. 17 columns × 50 rows = 850 binds, so 50 rows/chunk is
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

/** Whether SQLite currently holds at least one synced event row. */
export function hasStoredCalendarEvents(): boolean {
  if (typeof db.select !== "function") return true
  return (
    db.select({ uid: calendarEvents.uid }).from(calendarEvents).limit(1).all()
      .length > 0
  )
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
  updatedAt?: ReadonlyMap<string, string>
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
        awaitingClasses: userCalendars.awaitingClasses,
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
    // Commit the first download and its date with the classes, even for an
    // empty school response. A later name update can fail independently.
    const first = held.filter(
      ({ id, awaitingClasses }) => awaitingClasses && replaced.has(id),
    )
    if (first.length > 0)
      writeDeviceData(
        first.map(({ id }) => {
          const lastUpdatedAt = answer?.updatedAt?.get(id)
          return {
            do: "describeCalendar",
            calendarId: id,
            awaitingClasses: false,
            ...(lastUpdatedAt && { calendar: { lastUpdatedAt } }),
          }
        }),
        { tx },
      )
    return {
      written: writeRows(
        tx,
        rows.filter((row) => replaced.has(row.userCalendarId)),
        [...keptIds],
        replaced,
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

/** The first occurrence of each trimmed school id *within its calendar*. */
function dedupeByUid(
  rows: readonly CalendarEventInsert[],
): CalendarEventInsert[] {
  const calendars = new Map<string, Set<string>>()
  const unique: CalendarEventInsert[] = []
  for (const row of rows) {
    const uid = row.uid.trim()
    if (!uid) continue
    let seen = calendars.get(row.userCalendarId)
    if (!seen) calendars.set(row.userCalendarId, (seen = new Set()))
    if (seen.has(uid)) continue
    seen.add(uid)
    unique.push({ ...row, uid })
  }
  return unique
}

/**
 * Most classes keep their school id everywhere. When different meetings reuse it,
 * give *each* meeting its own local route, leaving the ambiguous id unclaimed.
 * Use the shared class identity (id, school title and UTC second), never the room.
 * Unusable identities cannot be matched safely across calendars.
 */
function assignDisplayIds(rows: CalendarEventInsert[]): void {
  const groups = new Map<string, CalendarEventInsert[]>()
  for (const [sourceOrder, row] of rows.entries()) {
    row.sourceOrder = sourceOrder
    row.displayUid = null
    const group = groups.get(row.uid)
    if (group) group.push(row)
    else groups.set(row.uid, [row])
  }
  const taken = new Set(groups.keys())
  for (const group of groups.values()) {
    if (group.length === 1) continue
    // Identical school payloads need no hashing, even for large shared feeds.
    const first = group[0]!
    if (
      group.every(
        (row) => row.title === first.title && row.startsAt === first.startsAt,
      )
    )
      continue
    const meetings = new Map<string, CalendarEventInsert[]>()
    for (const row of group) {
      const key =
        getClassMarkKey({
          uid: row.uid,
          title: row.title,
          start: row.startsAt,
        }) ?? JSON.stringify([row.uid, row.userCalendarId])
      const meeting = meetings.get(key)
      if (meeting) meeting.push(row)
      else meetings.set(key, [row])
    }
    if (meetings.size === 1) continue
    for (const [key, meeting] of meetings) {
      let id = `class-${key}`
      while (taken.has(id)) id = `_${id}`
      taken.add(id)
      for (const row of meeting) row.displayUid = id
    }
  }
}

function writeRows(
  tx: Transaction,
  rows: readonly CalendarEventInsert[],
  keptCalendars: readonly string[] = [],
  received?: ReadonlySet<string>,
): number {
  function replace() {
    const next = dedupeByUid(rows)
    const written = next.length
    // An omitted source can share a class (or just its uid) with a new one.
    // Keep its entire payload, after the fresh ones in its previous order.
    if (keptCalendars.length > 0) {
      const kept = tx
        .select()
        .from(calendarEvents)
        .where(inArray(calendarEvents.userCalendarId, [...keptCalendars]))
        .orderBy(asc(calendarEvents.sourceOrder))
        .all()
      for (const row of kept) next.push(row)
    }
    assignDisplayIds(next)
    // A WHERE keeps SQLite from skipping the update hook on a truncate.
    tx.delete(calendarEvents)
      .where(sql`1 = 1`)
      .run()
    for (let i = 0; i < next.length; i += INSERT_CHUNK_SIZE) {
      tx.insert(calendarEvents)
        .values(next.slice(i, i + INSERT_CHUNK_SIZE))
        .run()
    }
    return written
  }
  return replaceTimetable(
    tx,
    () => replaceMarkedClasses(tx, replace, received),
    received,
  )
}
