import { and, eq, getTableColumns, inArray, isNull, or, sql } from "drizzle-orm"
import type { SQLiteDatabase } from "expo-sqlite"

import { calendarEvents } from "./schema"
import type { Transaction } from "./write-records"

export const classSourceColumns = {
  uid: calendarEvents.uid,
  displayUid: calendarEvents.displayUid,
  title: calendarEvents.title,
  start: calendarEvents.startsAt,
  end: calendarEvents.endsAt,
  location: calendarEvents.location,
  calendarId: calendarEvents.userCalendarId,
  allDay: calendarEvents.allDay,
}

/** Screens, routes, reminders and filters use the same id for one meeting. */
export const classEventId = sql<string>`coalesce(${calendarEvents.displayUid}, ${calendarEvents.uid})`
export const classColumns = {
  ...getTableColumns(calendarEvents),
  uid: classEventId,
}

/**
 * Indexed predicate equivalent to `coalesce(display_uid, uid) = id`:
 * searches the composite PK on `uid` (when `display_uid` is null) and the
 * partial `calendar_events_display_uid_idx` index (when `display_uid` is set).
 */
export const matchClassEventId = (id: string) =>
  or(
    and(isNull(calendarEvents.displayUid), eq(calendarEvents.uid, id)),
    eq(calendarEvents.displayUid, id),
  )

/**
 * Indexed predicate equivalent to `coalesce(display_uid, uid) IN ids`.
 * An empty list evaluates to SQL false (`0`).
 */
export const matchClassEventIds = (ids: readonly string[]) =>
  ids.length === 0
    ? sql`0`
    : or(
        and(
          isNull(calendarEvents.displayUid),
          inArray(calendarEvents.uid, [...ids]),
        ),
        inArray(calendarEvents.displayUid, [...ids]),
      )

/**
 * Choose the first visible source in reply order, falling back to the first
 * hidden one for details and tasks. Lists still apply the student's filters.
 * Resolve this on every read so visibility and deletion work offline. The
 * composite primary key bounds the lookup to copies of this school id.
 */
export const preferredClass = sql`not exists (
  select 1 from calendar_events as candidate
  left join user_calendars as other on other.id = candidate.user_calendar_id
  left join user_calendars as current on current.id = calendar_events.user_calendar_id
  where candidate.uid = calendar_events.uid
    and candidate.display_uid is calendar_events.display_uid
    and candidate.user_calendar_id <> calendar_events.user_calendar_id
    and (-coalesce(other.visible, -1), candidate.source_order, candidate.user_calendar_id)
      < (-coalesce(current.visible, -1), calendar_events.source_order, calendar_events.user_calendar_id)
)`

/** One event payload as consumed by the screens, without storage metadata. */
export type CalendarClassRow = Omit<
  typeof calendarEvents.$inferSelect,
  "displayUid" | "sourceOrder"
>

export type CalendarEventInsert = typeof calendarEvents.$inferInsert

type RawCalendarEventRow = readonly [
  uid: string,
  displayUid: string | null,
  sourceOrder: number,
  title: string,
  color: string,
  groupColor: string,
  startsAt: string,
  endsAt: string,
  exportedAt: string,
  location: string | null,
  description: string | null,
  allDay: number,
  teachers: string,
  tags: string,
  fields: string | null,
  type: string,
  userCalendarId: string,
]

const SELECT_ALL_SQL =
  'select "uid", "display_uid", "source_order", "title", "color", "group_color", "starts_at", "ends_at", "exported_at", "location", "description", "all_day", "teachers", "tags", "fields", "type", "user_calendar_id" from "calendar_events"'

const INSERT_EVENT_SQL =
  'insert into "calendar_events" ("uid", "display_uid", "source_order", "title", "color", "group_color", "starts_at", "ends_at", "exported_at", "location", "description", "all_day", "teachers", "tags", "fields", "type", "user_calendar_id") values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'

const UPDATE_EVENT_SQL =
  'update "calendar_events" set "display_uid" = ?, "source_order" = ?, "title" = ?, "color" = ?, "group_color" = ?, "starts_at" = ?, "ends_at" = ?, "exported_at" = ?, "location" = ?, "description" = ?, "all_day" = ?, "teachers" = ?, "tags" = ?, "fields" = ?, "type" = ? where "uid" = ? and "user_calendar_id" = ?'

const UPDATE_ORDER_SQL =
  'update "calendar_events" set "source_order" = ? where "uid" = ? and "user_calendar_id" = ?'

const DELETE_EVENT_SQL =
  'delete from "calendar_events" where "uid" = ? and "user_calendar_id" = ?'

function hasPayloadChange(
  prev: RawCalendarEventRow,
  next: CalendarEventInsert,
): boolean {
  return (
    (next.displayUid ?? null) !== prev[1] ||
    next.title !== prev[3] ||
    next.color !== prev[4] ||
    next.groupColor !== prev[5] ||
    next.startsAt !== prev[6] ||
    next.endsAt !== prev[7] ||
    next.exportedAt !== prev[8] ||
    (next.location ?? null) !== prev[9] ||
    (next.description ?? null) !== prev[10] ||
    (next.allDay ? 1 : 0) !== prev[11] ||
    next.teachers !== prev[12] ||
    next.tags !== prev[13] ||
    (next.fields ?? null) !== prev[14] ||
    next.type !== prev[15]
  )
}

/**
 * Replaces `calendar_events` inside an open synchronous transaction using reused
 * prepared statements and an incremental diff against the stored rows.
 *
 * Unchanged rows perform zero SQL writes, zero index updates and zero SQLite
 * update-hook notifications; new/changed/removed rows each reuse one prepared
 * statement that is finalized in `finally` before returning.
 */
export function replaceCalendarEventRows(
  expoDb: SQLiteDatabase,
  tx: Transaction,
  rows: readonly CalendarEventInsert[],
): void {
  if (rows.length === 0) {
    // A WHERE keeps SQLite from skipping the update hook on a truncate.
    tx.delete(calendarEvents)
      .where(sql`1 = 1`)
      .run()
    return
  }

  let existingRows: RawCalendarEventRow[]
  const selectStmt = expoDb.prepareSync(SELECT_ALL_SQL)
  try {
    existingRows = selectStmt
      .executeForRawResultSync([])
      .getAllSync() as unknown as RawCalendarEventRow[]
  } finally {
    selectStmt.finalizeSync()
  }

  if (existingRows.length === 0) {
    const insertStmt = expoDb.prepareSync(INSERT_EVENT_SQL)
    try {
      for (const row of rows) {
        insertStmt.executeSync([
          row.uid,
          row.displayUid ?? null,
          row.sourceOrder ?? 0,
          row.title,
          row.color,
          row.groupColor,
          row.startsAt,
          row.endsAt,
          row.exportedAt,
          row.location ?? null,
          row.description ?? null,
          row.allDay ? 1 : 0,
          row.teachers,
          row.tags,
          row.fields ?? null,
          row.type,
          row.userCalendarId,
        ])
      }
    } finally {
      insertStmt.finalizeSync()
    }
    return
  }

  const existing = new Map<string, RawCalendarEventRow>()
  for (const row of existingRows) {
    existing.set(`${row[16]}\0${row[0]}`, row)
  }

  const toInsert: CalendarEventInsert[] = []
  const toUpdate: CalendarEventInsert[] = []
  const toUpdateOrder: CalendarEventInsert[] = []

  for (const row of rows) {
    const key = `${row.userCalendarId}\0${row.uid}`
    const prev = existing.get(key)
    if (!prev) {
      toInsert.push(row)
      continue
    }
    existing.delete(key)
    if (hasPayloadChange(prev, row)) toUpdate.push(row)
    else if ((row.sourceOrder ?? 0) !== prev[2]) toUpdateOrder.push(row)
  }

  if (existing.size > 0) {
    const deleteStmt = expoDb.prepareSync(DELETE_EVENT_SQL)
    try {
      for (const prev of existing.values()) {
        deleteStmt.executeSync([prev[0], prev[16]])
      }
    } finally {
      deleteStmt.finalizeSync()
    }
  }

  if (toUpdate.length > 0) {
    const updateStmt = expoDb.prepareSync(UPDATE_EVENT_SQL)
    try {
      for (const row of toUpdate) {
        updateStmt.executeSync([
          row.displayUid ?? null,
          row.sourceOrder ?? 0,
          row.title,
          row.color,
          row.groupColor,
          row.startsAt,
          row.endsAt,
          row.exportedAt,
          row.location ?? null,
          row.description ?? null,
          row.allDay ? 1 : 0,
          row.teachers,
          row.tags,
          row.fields ?? null,
          row.type,
          row.uid,
          row.userCalendarId,
        ])
      }
    } finally {
      updateStmt.finalizeSync()
    }
  }

  if (toUpdateOrder.length > 0) {
    const updateOrderStmt = expoDb.prepareSync(UPDATE_ORDER_SQL)
    try {
      for (const row of toUpdateOrder) {
        updateOrderStmt.executeSync([
          row.sourceOrder ?? 0,
          row.uid,
          row.userCalendarId,
        ])
      }
    } finally {
      updateOrderStmt.finalizeSync()
    }
  }

  if (toInsert.length > 0) {
    const insertStmt = expoDb.prepareSync(INSERT_EVENT_SQL)
    try {
      for (const row of toInsert) {
        insertStmt.executeSync([
          row.uid,
          row.displayUid ?? null,
          row.sourceOrder ?? 0,
          row.title,
          row.color,
          row.groupColor,
          row.startsAt,
          row.endsAt,
          row.exportedAt,
          row.location ?? null,
          row.description ?? null,
          row.allDay ? 1 : 0,
          row.teachers,
          row.tags,
          row.fields ?? null,
          row.type,
          row.userCalendarId,
        ])
      }
    } finally {
      insertStmt.finalizeSync()
    }
  }
}
