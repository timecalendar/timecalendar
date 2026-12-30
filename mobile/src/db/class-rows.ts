import {
  and,
  eq,
  getTableColumns,
  inArray,
  isNull,
  or,
  type SQL,
  sql,
} from "drizzle-orm"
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
 * lets SQLite plan a `MULTI-INDEX OR` over the composite PK (`uid`) and
 * `calendar_events_display_uid_idx` (when `display_uid` is set).
 */
export const matchClassEventId = (id: string): SQL =>
  or(
    and(isNull(calendarEvents.displayUid), eq(calendarEvents.uid, id)),
    eq(calendarEvents.displayUid, id),
  )!

/**
 * Indexed predicate equivalent to `coalesce(display_uid, uid) IN ids`:
 * lets SQLite plan a `MULTI-INDEX OR` over the composite PK (`uid`) and
 * `calendar_events_display_uid_idx`. An empty list evaluates to SQL false (`0`).
 */
export const matchClassEventIds = (ids: readonly string[]): SQL =>
  ids.length === 0
    ? sql`0`
    : or(
        and(
          isNull(calendarEvents.displayUid),
          inArray(calendarEvents.uid, [...ids]),
        ),
        inArray(calendarEvents.displayUid, [...ids]),
      )!

/**
 * The first visible source in reply order, falling back to the first hidden one
 * for details and tasks. Materialized in `calendar_events.is_preferred` by
 * `recomputePreferredClasses` on every write to `calendar_events` or
 * `user_calendars`. Uses literal `1` (not a bound parameter) so SQLite matches
 * partial indexes defined with `WHERE is_preferred = 1` at compile time.
 */
export const preferredClass = sql`${calendarEvents.isPreferred} = 1`

/**
 * Literal `'exam'` predicate (not a bound parameter) so SQLite matches the
 * partial `calendar_events_exam_idx` (`WHERE type = 'exam'`).
 */
export const examClass = sql`${calendarEvents.type} = 'exam'`

/**
 * Recomputes `calendar_events.is_preferred` atomically inside `tx`, updating
 * only rows whose preferred bit actually changed. Must be called by every write
 * path that mutates `calendar_events` or `user_calendars` (existence, id, or
 * visibility).
 *
 * Preference rule per `(uid, display_uid)` partition (NULLs grouped together):
 *   1. Visible calendar (`visible = 1` -> -1)
 *   2. Hidden calendar (`visible = 0` -> 0)
 *   3. Missing calendar (`visible IS NULL` -> 1)
 * Ties broken by `source_order ASC`, then `user_calendar_id ASC` (unique by PK).
 */
export function recomputePreferredClasses(tx: Pick<Transaction, "run">): void {
  tx.run(sql`
    with ranked as (
      select
        ce.uid,
        ce.user_calendar_id,
        case
          when row_number() over (
            partition by ce.uid, ce.display_uid
            order by
              -coalesce(uc.visible, -1),
              ce.source_order,
              ce.user_calendar_id
          ) = 1 then 1
          else 0
        end as next_preferred
      from calendar_events as ce
      left join user_calendars as uc
        on uc.id = ce.user_calendar_id
    )
    update calendar_events
    set is_preferred = ranked.next_preferred
    from ranked
    where calendar_events.uid = ranked.uid
      and calendar_events.user_calendar_id = ranked.user_calendar_id
      and calendar_events.is_preferred <> ranked.next_preferred
  `)
}

/** One event payload as consumed by the screens, without storage metadata. */
export type CalendarClassRow = Omit<
  typeof calendarEvents.$inferSelect,
  "displayUid" | "sourceOrder" | "isPreferred"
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
    recomputePreferredClasses(tx)
    return
  }

  const existing = new Map<string, RawCalendarEventRow>()
  for (const row of existingRows) {
    existing.set(`${row[16]}\0${row[0]}`, row)
  }

  const toInsert: CalendarEventInsert[] = []
  const toUpdate: CalendarEventInsert[] = []
  const toUpdateOrder: CalendarEventInsert[] = []
  let hasPreferredKeyChange = false

  for (const row of rows) {
    const key = `${row.userCalendarId}\0${row.uid}`
    const prev = existing.get(key)
    if (!prev) {
      toInsert.push(row)
      continue
    }
    existing.delete(key)
    if (hasPayloadChange(prev, row)) {
      if (
        (row.displayUid ?? null) !== prev[1] ||
        (row.sourceOrder ?? 0) !== prev[2]
      ) {
        hasPreferredKeyChange = true
      }
      toUpdate.push(row)
    } else if ((row.sourceOrder ?? 0) !== prev[2]) {
      toUpdateOrder.push(row)
    }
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

  if (
    existing.size > 0 ||
    toInsert.length > 0 ||
    toUpdateOrder.length > 0 ||
    hasPreferredKeyChange
  ) {
    recomputePreferredClasses(tx)
  }
}
