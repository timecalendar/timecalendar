import {
  checklistItems,
  db,
  eq,
  ID_PADDING,
  isNull,
  personalEvents,
  placeLearned,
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
  loneAliases,
  sourcesByUid,
  hasUnansweredCalendar,
  type StudentTimetable,
} from "./timetable"

// A task saved by an older version, or imported from the old app, only knows the id
// of its class. Schools change these ids, and use some again for another class. So
// the task takes a copy of its class while the id is still the right one, and after
// that an id alone finds nothing.

type Task = { uuid: string; eventUid: string }

const taskColumns = () => ({
  uuid: checklistItems.uuid,
  eventUid: trimmedChecklistEventUid(),
})

const repair = ({ uuid }: Task, owner: TaskOwner): StudentEdit => ({
  do: "change",
  kind: "task",
  record: uuid,
  fields: { owner },
  isRepair: true,
})

// Keep personal events in the snapshot too. If a school later reuses a
// personal id we need to know whether the class was there before.
const findTasksWithoutOwner = (tx: Transaction): Task[] =>
  tx
    .select(taskColumns())
    .from(checklistItems)
    .where(isNull(checklistItems.owner))
    .all()
    .filter(({ eventUid }) => eventUid !== "")

const isEvent = (tx: Transaction, uid: string): boolean =>
  tx
    .select({ uid: personalEvents.uid })
    .from(personalEvents)
    .where(eq(sql`trim(${personalEvents.uid}, ${ID_PADDING})`, uid))
    .limit(1)
    .all().length > 0

interface Coverage {
  before?: StudentTimetable | undefined
  received?: ReadonlySet<string> | undefined
}

/**
 * A uid alone is not enough to pick between different meetings. If their
 * sources converge we can take a copy. If a candidate disappears, leave the
 * task for manual assignment instead of giving it to the survivor.
 */
function saveTaskOwners(
  tx: Transaction,
  { before, received }: Coverage = {},
): StudentTimetable | undefined {
  const tasks = findTasksWithoutOwner(tx)
  if (tasks.length === 0) return
  const timetable = loadTimetable(tx)
  const isLoaded = timetable.calendars.length > 0 && !hasEmptyCalendar(tx)
  const waiting = hasUnansweredCalendar(timetable, received)
  const alreadyShown = new Set(
    before?.sources.map(({ calendarId }) => calendarId),
  )
  const former = sourcesByUid(before)
  const now = sourcesByUid(timetable)
  const survivors = loneAliases(timetable)
  const edits = tasks.flatMap((task) => {
    const { eventUid } = task
    const present = timetable.classes.get(eventUid)
    const previous = former.get(eventUid)
    const current = now.get(eventUid)
    const isNew =
      present &&
      alreadyShown.has(present.calendarId) &&
      !previous?.has(present.calendarId)
    const lostCandidate =
      previous && [...previous].some((id) => !current?.has(id))
    // A copy delayed by a still-loading calendar belongs to the old class.
    // The school may have changed its id or reused it in this answer.
    const old = before && copyPresentClass(before, eventUid)
    if (old && (lostCandidate || present)) return [repair(task, { class: old })]
    if (isNew || lostCandidate || survivors.has(eventUid))
      return [
        repair(
          task,
          isEvent(tx, eventUid)
            ? { personalEvent: eventUid }
            : { classId: eventUid },
        ),
      ]
    if (waiting && !previous) return []
    const copy = copyPresentClass(timetable, eventUid)
    if (copy) return [repair(task, { class: copy })]
    return isLoaded && !current && !isEvent(tx, eventUid)
      ? [repair(task, { classId: eventUid })]
      : []
  })
  writeStudentEdits(edits, { tx })
  return timetable
}

/** Take copies before replacing the timetable, then resolve waiting tasks. */
export function replaceTimetable<T>(
  tx: Transaction,
  replace: () => T,
  received?: ReadonlySet<string>,
): T {
  placeLearned(tx)
  const before = saveTaskOwners(tx)
  const result = replace()
  saveTaskOwners(tx, { before, received })
  return result
}

/**
 * At the start of the app, before a calendar can be removed with its classes. A
 * failure does not stop the app: each refresh does it again, before it writes.
 */
export function saveTaskOwnersAtStart(): void {
  try {
    db.transaction((tx) => {
      placeLearned(tx)
      saveTaskOwners(tx)
    })
  } catch (error) {
    recordUnknownError(error, "event-checklists/save-owners")
  }
}
