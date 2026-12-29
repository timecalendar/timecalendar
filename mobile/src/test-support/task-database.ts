import type { TimetableClass } from "@timecalendar/client-core/classes"
import { getDerivedId } from "@timecalendar/client-core/sync/engine"

import {
  calendarEvents,
  classEventId,
  and,
  eq,
  checklistItems,
  dateMarks,
  db,
  personalEvents,
} from "@/db"
import type { StoredEvents } from "@/features/personal-events"

import { clientOf } from "./app-database"

// Rows for the tests of the tasks on a real database (node-expo-sqlite.ts).

const SAVED_AT = "2026-06-14T09:00:00.000Z"

type ClassRow = typeof calendarEvents.$inferInsert
type TaskRow = typeof checklistItems.$inferInsert

/** The previous version had room for the first class of each school id only. */
export const previousCache = (events: TimetableClass[]) =>
  events.filter(
    ({ uid }, i) => events.findIndex((one) => one.uid === uid) === i,
  )

/** The id a screen gives to a class from the examples, including reused school ids. */
export const shownId = ({ uid, calendarId }: TimetableClass) =>
  db
    .select({ id: classEventId })
    .from(calendarEvents)
    .where(
      and(
        eq(calendarEvents.uid, uid.trim()),
        eq(calendarEvents.userCalendarId, calendarId || "cal-1"),
      ),
    )
    .get()!.id

export const classRow = ({
  uid,
  title,
  start,
  end,
  location,
  calendarId,
}: Partial<Omit<TimetableClass, "uid">> & {
  uid: string
  end?: string | null
}): ClassRow => ({
  uid,
  title: title ?? "Algèbre TD",
  color: "#112233",
  groupColor: "#112233",
  startsAt: start ?? "2026-10-05T06:00:00.000Z",
  endsAt: end ?? "2026-10-05T08:00:00.000Z",
  exportedAt: "2026-09-01T00:00:00.000Z",
  location: location ?? null,
  description: null,
  allDay: false,
  teachers: "[]",
  tags: "[]",
  fields: null,
  type: "td",
  userCalendarId: calendarId ?? "cal-1",
})

// The rows below are written in SQL, with the columns that every version has: Drizzle
// names those of today.

/** Refresh as an older build would, both before the migration and on rollback. */
export function refreshAsBefore(rows: readonly ClassRow[]): void {
  const database = clientOf(db)
  db.transaction(() => {
    database.runSync("DELETE FROM calendar_events WHERE 1 = 1")
    for (const row of rows)
      database.runSync(
        `INSERT INTO calendar_events
         (uid, title, color, group_color, starts_at, ends_at, exported_at,
          location, description, all_day, teachers, tags, fields, type, user_calendar_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        row.uid,
        row.title,
        row.color,
        row.groupColor,
        row.startsAt,
        row.endsAt,
        row.exportedAt,
        row.location ?? null,
        row.description ?? null,
        Number(row.allDay),
        row.teachers,
        row.tags,
        row.fields ?? null,
        row.type,
        row.userCalendarId,
      )
  })
}

export function insertCalendars(...ids: string[]): void {
  for (const id of ids)
    clientOf(db).runSync(
      `INSERT INTO user_calendars
       (id, token, name, school_name, visible, created_at, last_updated_at)
       VALUES (?, ?, ?, 'School', 1, ?, ?)`,
      id,
      `token-${id}`,
      id,
      SAVED_AT,
      SAVED_AT,
    )
}

export const insertPersonalEvent = (uid: string): void =>
  void clientOf(db).runSync(
    `INSERT INTO personal_events
     (uid, title, color, starts_at, ends_at, exported_at)
     VALUES (?, 'Dentist', '#E91E63', '2026-12-15T10:00:00.000Z',
             '2026-12-15T11:00:00.000Z', ?)`,
    uid,
    SAVED_AT,
  )

/** The events of the student are these ones, and no other. */
export function saveEvents({ rows, marks }: StoredEvents): void {
  db.delete(personalEvents).run()
  db.delete(dateMarks).run()
  for (const { day: _, ...row } of rows)
    db.insert(personalEvents).values(row).run()
  for (const { date, hidden } of marks)
    db.insert(dateMarks)
      .values({
        id: getDerivedId("dateMark", date.event, date.day),
        ...date,
        hidden,
      })
      .run()
}

/**
 * A task without a class or event of its own yet, as one of the old app before the first
 * refresh. `order` is its place among those with the same id.
 */
export const insertOldTask = (
  uuid: string,
  eventUid: string,
  order = 1,
  content = `Task ${uuid}`,
): void =>
  void db
    .insert(checklistItems)
    .values({
      uuid,
      eventUid,
      content,
      isChecked: false,
      order: 0,
      position: `V${String(order).padStart(3, "0")}V`,
      createdAt: SAVED_AT,
      updatedAt: SAVED_AT,
    })
    .run()

export const readTaskRows = (): Map<string, Required<TaskRow>> =>
  new Map(
    db
      .select()
      .from(checklistItems)
      .all()
      .map((row) => [row.uuid, row as Required<TaskRow>]),
  )

export const ownerOf = (uuid: string): Record<string, unknown> | null =>
  JSON.parse(readTaskRows().get(uuid)?.owner ?? "null") as Record<
    string,
    unknown
  > | null

/** The screens read again on the turn after a change: wait for it inside `act`. */
export const screensToFollow = (): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, 0)
  })
