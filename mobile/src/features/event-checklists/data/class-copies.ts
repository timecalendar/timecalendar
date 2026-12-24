import {
  and,
  calendarEvents,
  checklistItems,
  db,
  ID_PADDING,
  inArray,
  isNull,
  notInArray,
  or,
  personalEvents,
  type SavedClass,
  sql,
  type StudentEdit,
  type Transaction,
  userCalendars,
  writeStudentEdits,
} from "@/db"
import { recordUnknownError } from "@/firebase"

import { trimmedChecklistEventUid } from "./owner-uid"
import { copyPresentClass, loadTimetable } from "./timetable"

// A task saved by an older version, or imported from the old app, only knows the id
// of its class. Schools change these ids, and use some again for another class. So
// the task takes a copy of its class while the id is still the right one, and after
// that an id alone finds nothing.

type Task = { uuid: string; eventUid: string; updatedAt: string | null }

const taskColumns = () => ({
  uuid: checklistItems.uuid,
  eventUid: trimmedChecklistEventUid(),
  updatedAt: checklistItems.updatedAt,
})

/** The student changed nothing: no new date, and no time for an account. */
const repair = (
  { uuid, updatedAt }: Task,
  owner: { class: SavedClass } | { classId: string },
): StudentEdit => ({
  do: "change",
  kind: "task",
  record: uuid,
  fields: { owner },
  details: { updatedAt },
  isRepair: true,
})

/** Is there a calendar that shows no class: empty, or not loaded yet? */
const hasEmptyCalendar = (tx: Transaction): boolean =>
  tx
    .select({ id: userCalendars.id })
    .from(userCalendars)
    .where(
      notInArray(
        userCalendars.id,
        tx
          .selectDistinct({ id: calendarEvents.userCalendarId })
          .from(calendarEvents),
      ),
    )
    .limit(1)
    .all().length > 0

/**
 * The tasks of an older version, without those of an event of the student. On the same
 * id, a page shows the class: the task is its own.
 */
const findTasksWithoutOwner = (tx: Transaction): Task[] =>
  tx
    .select(taskColumns())
    .from(checklistItems)
    .where(
      and(
        isNull(checklistItems.owner),
        or(
          notInArray(
            trimmedChecklistEventUid(),
            tx
              .select({
                uid: sql<string>`trim(${personalEvents.uid}, ${ID_PADDING})`,
              })
              .from(personalEvents),
          ),
          inArray(
            trimmedChecklistEventUid(),
            tx.select({ uid: calendarEvents.uid }).from(calendarEvents),
          ),
        ),
      ),
    )
    .all()
    .filter(({ eventUid }) => eventUid !== "")

/**
 * Gives an owner to the tasks of an older version. One whose class is gone keeps the
 * id, unless a calendar shows nothing yet: the class may come with it.
 */
export function saveTaskOwners(tx: Transaction): void {
  const tasks = findTasksWithoutOwner(tx)
  if (tasks.length === 0) return
  const timetable = loadTimetable(tx)
  const isLoaded = timetable.calendars.length > 0 && !hasEmptyCalendar(tx)
  const edits = tasks.flatMap((task) => {
    const { eventUid } = task
    const copy = copyPresentClass(timetable, eventUid)
    if (copy) return [repair(task, { class: copy })]
    return isLoaded && !timetable.classes.has(eventUid)
      ? [repair(task, { classId: eventUid })]
      : []
  })
  writeStudentEdits(edits, { tx })
}

/**
 * Every replacement of the timetable goes through here: `replace` writes the new
 * classes, and the tasks took a copy of the old ones first. All in one transaction,
 * so a refresh that fails half way changes nothing.
 */
export function replaceTimetable<T>(tx: Transaction, replace: () => T): T {
  saveTaskOwners(tx)
  const result = replace()
  saveTaskOwners(tx)
  return result
}

/**
 * At the start of the app, before a calendar can be removed with its classes. A
 * failure does not stop the app: each refresh does it again, before it writes.
 */
export function saveTaskOwnersAtStart(): void {
  try {
    db.transaction(saveTaskOwners)
  } catch (error) {
    recordUnknownError(error, "event-checklists/save-owners")
  }
}
