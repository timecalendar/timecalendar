import { getTableColumns, sql } from "drizzle-orm"

import { calendarEvents } from "./schema"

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
