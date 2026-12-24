import {
  and,
  calendarEvents,
  checklistItems,
  db,
  eq,
  ID_PADDING,
  inArray,
  isNull,
  notInArray,
  or,
  personalEvents,
  sql,
  type StudentEdit,
  type TaskOwner,
  type Transaction,
  writeStudentEdits,
} from "@/db"
import { recordUnknownError } from "@/firebase"

import { trimmedChecklistEventUid } from "./owner-uid"
import {
  copyPresentClass,
  hasEmptyCalendar,
  loadTimetable,
  readShownCalendars,
} from "./timetable"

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
const repair = ({ uuid, updatedAt }: Task, owner: TaskOwner): StudentEdit => ({
  do: "change",
  kind: "task",
  record: uuid,
  fields: { owner },
  details: { updatedAt },
  isRepair: true,
})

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

const isEvent = (tx: Transaction, uid: string): boolean =>
  tx
    .select({ uid: personalEvents.uid })
    .from(personalEvents)
    .where(eq(sql`trim(${personalEvents.uid}, ${ID_PADDING})`, uid))
    .limit(1)
    .all().length > 0

/**
 * Gives an owner to the tasks of an older version. One whose class is gone keeps the
 * id, unless a calendar shows nothing yet: the class may come with it.
 *
 * `alreadyShown`: the calendars that had classes before this refresh. The class was not
 * there, so one that comes now with the id is another one, and this is settled at once:
 * at the next refresh nothing would tell it from the right one.
 */
export function saveTaskOwners(
  tx: Transaction,
  alreadyShown: ReadonlySet<string> = new Set(),
): void {
  const tasks = findTasksWithoutOwner(tx)
  if (tasks.length === 0) return
  const timetable = loadTimetable(tx)
  const isLoaded = timetable.calendars.length > 0 && !hasEmptyCalendar(tx)
  const edits = tasks.flatMap((task) => {
    const { eventUid } = task
    const calendarId = timetable.classes.get(eventUid)?.calendarId
    if (calendarId && alreadyShown.has(calendarId))
      return [
        repair(
          task,
          isEvent(tx, eventUid)
            ? { personalEvent: eventUid }
            : { classId: eventUid },
        ),
      ]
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
  const alreadyShown = readShownCalendars(tx)
  const result = replace()
  saveTaskOwners(tx, alreadyShown)
  return result
}

/**
 * At the start of the app, before a calendar can be removed with its classes. A
 * failure does not stop the app: each refresh does it again, before it writes.
 */
export function saveTaskOwnersAtStart(): void {
  try {
    db.transaction((tx) => saveTaskOwners(tx))
  } catch (error) {
    recordUnknownError(error, "event-checklists/save-owners")
  }
}
