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
  userCalendars,
} from "@/db"
import type { StoredEvents } from "@/features/personal-events"

import { clientOf } from "./app-database"

// Rows for the tests of the tasks on a real database (node-expo-sqlite.ts).

const SAVED_AT = "2026-06-14T09:00:00.000Z"

type ClassRow = typeof calendarEvents.$inferInsert
type TaskRow = typeof checklistItems.$inferInsert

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

export function insertCalendars(...ids: string[]): void {
  for (const id of ids)
    db.insert(userCalendars)
      .values({
        id,
        subscriptionId: `subscription-${id}`,
        token: `token-${id}`,
        name: id,
        schoolName: "School",
        visible: true,
        createdAt: SAVED_AT,
        lastUpdatedAt: SAVED_AT,
      })
      .run()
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
 * refresh. `rank` is its place among those with the same id.
 */
export const insertOldTask = (
  uuid: string,
  eventUid: string,
  rank = 1,
  content = `Task ${uuid}`,
): void =>
  void db
    .insert(checklistItems)
    .values({
      uuid,
      eventUid,
      content,
      isChecked: false,
      position: `V${String(rank).padStart(3, "0")}V`,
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
