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
 * The first visible source in reply order, falling back to the first hidden one
 * for details and tasks. Materialized in `calendar_events.is_preferred` by
 * `recomputePreferredClasses` on every write to `calendar_events` or
 * `user_calendars`. Uses literal `1` (not a bound parameter) so SQLite matches
 * partial indexes defined with `WHERE is_preferred = 1` at compile time.
 */
export const preferredClass = sql`${calendarEvents.isPreferred} = 1`

/**
 * Literal `'exam'` predicate (not a bound parameter) so SQLite matches the
 * partial `calendar_events_exam_idx` (`WHERE type = 'exam' AND is_preferred = 1`).
 */
export const examClass = sql`${calendarEvents.type} = 'exam'`

/**
 * Sargable equivalent of `coalesce(display_uid, uid) = id`: lets SQLite plan a
 * `MULTI-INDEX OR` over the primary key (`uid`) and `calendar_events_display_uid_idx`.
 */
export const classHasEventId = (id: string): SQL =>
  or(
    and(isNull(calendarEvents.displayUid), eq(calendarEvents.uid, id)),
    eq(calendarEvents.displayUid, id),
  )!

/**
 * Sargable equivalent of `coalesce(display_uid, uid) IN ids`: lets SQLite plan a
 * `MULTI-INDEX OR` over the primary key (`uid`) and `calendar_events_display_uid_idx`.
 */
export const classHasEventIdIn = (ids: readonly string[]): SQL =>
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
