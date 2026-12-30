import {
  copyClass,
  indexTimetable,
  type TimetableClass,
} from "@timecalendar/client-core/classes"
import {
  compareTasks,
  placeAfter,
  type PlacedTask,
  placeTask,
} from "@timecalendar/client-core/tasks"

import {
  and,
  calendarEvents,
  checklistItems,
  classSourceColumns,
  db,
  desc,
  eq,
  gte,
  inArray,
  lt,
  matchClassEventId,
  newId,
  notInArray,
  personalEvents,
  placeLearned,
  readTaskOwner,
  type RecordFields,
  type SavedClass,
  sql,
  type StudentEdit,
  type Transaction,
  writeStudentEdits,
} from "@/db"
import {
  type DateOfTasks,
  dateOfTasks,
  type DateToHold,
  EventChangedError,
  holdDate,
  isOnlyDate,
  refuseManyDates,
  refuseOtherDate,
  type SayMoved,
  tellAfter,
} from "@/features/personal-events/data"

import { isAsShown, type PickedClass } from "./picked-class"
import { loadTasks, type Task } from "./tasks"
import {
  loadTimetable,
  type StudentClass,
  type StudentTimetable,
} from "./timetable"
import type { ChecklistItem } from "./types"

// Every edit of a task by the student, through the one function that writes them. A
// throw means that nothing was saved.

/** What takes an edit back. It goes to `undoTaskEdit` whole. */
export type TaskUndo = readonly StudentEdit[]

/**
 * The id of a class on its page, a class picked in a list, or a date of an event of the
 * student: these two as the screen shows them.
 */
export type TaskTarget = string | PickedClass | DateToHold

const ONE_DAY_MS = 86_400_000
const MIN_TWIN_WINDOW_MS = Date.UTC(999, 0, 1)
const MAX_TWIN_WINDOW_MS = Date.UTC(9999, 11, 31, 23, 59, 59)
const LAST_POSITION = "~"

type ChecklistRow = typeof checklistItems.$inferSelect

/**
 * One transaction reads the lists, looks at the event and writes. What an account sent to
 * an older version takes its place first: an event can wait for its rule since the update.
 * The open screens hear of the event that a date gets for its first task.
 */
function editLists<T>(edit: (tx: Transaction, say: SayMoved) => T): T {
  return tellAfter((say) =>
    db.transaction((tx) => {
      placeLearned(tx)
      return edit(tx, say)
    }),
  )
}

const place = ({ id, position }: PlacedTask) =>
  ({
    do: "change",
    kind: "task",
    record: id,
    fields: { position },
  }) satisfies StudentEdit

/** A task that only makes room: the student did not move it. */
const makeRoom = (task: PlacedTask): StudentEdit => ({
  ...place(task),
  isRepair: true,
})

/**
 * These tasks of one list, in the order the student sees. Those that an account sent
 * without a position are the last ones: they take one after the others, which only move
 * when there is no room.
 */
function placeList(tx: Transaction, tasks: readonly Task[]): PlacedTask[] {
  const placed = tasks.filter(({ position }) => position !== null)
  const missing = tasks.length - placed.length
  const last = placed.at(-1)?.position ?? ""
  const added = missing === 0 ? [] : placeAfter(last, missing)
  const positions = added
    ? [...placed.map(({ position }) => position!), ...added]
    : placeAfter("", tasks.length)!
  const list = tasks.map(({ item }, index) => ({
    id: item.uuid,
    position: positions[index]!,
  }))
  const changed = list.filter((task, i) => task.position !== tasks[i]!.position)
  if (changed.length > 0) writeStudentEdits(changed.map(makeRoom), { tx })
  return list
}

/** Places a targeted set of checklist rows without building a full TaskBook. */
function placeRows(
  tx: Transaction,
  rows: readonly ChecklistRow[],
): PlacedTask[] {
  const sorted = [...rows]
    .map((row) => ({
      id: row.uuid,
      position: row.position ?? LAST_POSITION,
      row,
    }))
    .sort(compareTasks)
  const placed = sorted.filter(({ row }) => row.position !== null)
  const missing = sorted.length - placed.length
  const last = placed.at(-1)?.row.position ?? ""
  const added = missing === 0 ? [] : placeAfter(last, missing)
  const positions = added
    ? [...placed.map(({ row }) => row.position!), ...added]
    : placeAfter("", sorted.length)!
  const list = sorted.map(({ id }, index) => ({
    id,
    position: positions[index]!,
  }))
  const changed = list.filter(
    (task, i) => task.position !== sorted[i]!.row.position,
  )
  if (changed.length > 0) writeStudentEdits(changed.map(makeRoom), { tx })
  return list
}

/**
 * Targeted lookup for one class row by its display id or school uid,
 * matching `loadTimetable(tx).classes.get(uid)` via `MULTI-INDEX OR` over PK
 * (`uid`) and `calendar_events_display_uid_idx`.
 */
function findPresentClassRow(
  tx: Transaction,
  uid: string,
): (StudentClass & PickedClass) | undefined {
  return tx
    .select(classSourceColumns)
    .from(calendarEvents)
    .where(matchClassEventId(uid))
    .orderBy(desc(calendarEvents.isPreferred))
    .limit(1)
    .get()
}

/**
 * Builds the `ClassCopy` for one class using only rows within +-24h of
 * `present.start` (covering every valid ISO-8601 offset up to +-23:59), served
 * by `calendar_events_range_idx`. Equivalent to `copyPresentClass(loadTimetable(tx), uid)`.
 */
function copyPresentClassRow(
  tx: Transaction,
  present: StudentClass & PickedClass,
): SavedClass | null {
  const parsed = Date.parse(present.start)
  if (!Number.isFinite(parsed)) {
    return copyClass(present, indexTimetable([present], []))
  }
  const startSec = Math.floor(parsed / 1000)
  const loMs = Math.max(MIN_TWIN_WINDOW_MS, parsed - ONE_DAY_MS)
  const hiMs = Math.min(MAX_TWIN_WINDOW_MS, parsed + ONE_DAY_MS + 1000)
  const loIso = new Date(loMs).toISOString().slice(0, 19)
  const hiIso =
    hiMs >= MAX_TWIN_WINDOW_MS
      ? "9999-12-31T23:59:59\uffff"
      : new Date(hiMs).toISOString().slice(0, 19)
  const nearby = tx
    .select({
      uid: calendarEvents.uid,
      title: calendarEvents.title,
      start: calendarEvents.startsAt,
    })
    .from(calendarEvents)
    .where(
      and(
        inArray(calendarEvents.allDay, [false, true]),
        gte(calendarEvents.startsAt, loIso),
        lt(calendarEvents.startsAt, hiIso),
      ),
    )
    .all()
    .filter((row) => {
      const ms = Date.parse(row.start)
      return !Number.isFinite(ms) || Math.floor(ms / 1000) === startSec
    })
  const candidates: TimetableClass[] = [present, ...nearby]
  return copyClass(present, indexTimetable(candidates, []))
}

const sameStartSecond = (
  a: string | null | undefined,
  b: string | null | undefined,
): boolean => {
  if (!a || !b) return false
  if (a === b) return true
  const ta = Date.parse(a)
  const tb = Date.parse(b)
  return (
    Number.isFinite(ta) &&
    Number.isFinite(tb) &&
    Math.floor(ta / 1000) === Math.floor(tb / 1000)
  )
}

function memoizedTimetable(tx: Transaction): () => StudentTimetable {
  let timetable: StudentTimetable | undefined
  return () => (timetable ??= loadTimetable(tx))
}

const readFullList = (
  tx: Transaction,
  eventUid: string,
  today: () => StudentTimetable = memoizedTimetable(tx),
): PlacedTask[] =>
  placeList(tx, loadTasks(tx, today).byEvent.get(eventUid) ?? [])

/**
 * The tasks of a class or an event. Uses targeted `checklist_items` +
 * single-class lookups whenever unambiguous, falling back to full `loadTasks`
 * only when a task might match the target class through fuzzy class-tracking
 * rules (renamed/re-issued uid, moved class) or an id collision.
 */
function readList(
  tx: Transaction,
  eventUid: string,
  knownClass?: {
    row: StudentClass & PickedClass
    copy: SavedClass
  } | null,
  today?: () => StudentTimetable,
): PlacedTask[] {
  const present =
    knownClass !== undefined
      ? knownClass?.row
      : findPresentClassRow(tx, eventUid)
  const eventExists = hasEvent(tx, eventUid)
  if (!present && !eventExists) return []
  // Ultra-rare id collision between a synced class and a personal event.
  if (present && eventExists) return readFullList(tx, eventUid, today)

  if (!present) {
    const direct = tx
      .select()
      .from(checklistItems)
      .where(eq(checklistItems.eventUid, eventUid))
      .all()
    const matched = direct.filter((row) => {
      const known = readTaskOwner(row.owner)
      return known === null || (known !== "damaged" && "personalEvent" in known)
    })
    return placeRows(tx, matched)
  }

  const copy =
    knownClass !== undefined
      ? (knownClass?.copy ?? null)
      : copyPresentClassRow(tx, present)
  if (!copy) return []

  const schoolUid = present.uid
  const displayId = present.displayUid ?? present.uid
  const uids = schoolUid === displayId ? [schoolUid] : [schoolUid, displayId]
  const direct = tx
    .select()
    .from(checklistItems)
    .where(inArray(checklistItems.eventUid, uids))
    .all()

  const matched: ChecklistRow[] = []
  for (const row of direct) {
    const known = readTaskOwner(row.owner)
    if (known === "damaged") continue
    if (known === null) {
      if (row.eventUid === displayId) matched.push(row)
      continue
    }
    if ("class" in known) {
      const saved = known.class
      const isRule1 =
        saved.uid?.trim() === copy.uid &&
        saved.titleKey === copy.titleKey &&
        sameStartSecond(saved.start, copy.start)
      if (!isRule1) return readFullList(tx, eventUid, today)
      matched.push(row)
    }
  }

  // Could any other class-owned task match this class under rules 2, 3 or 4
  // (e.g. the school re-issued the class under a new uid)?
  const otherClassOwners = tx
    .select({ owner: checklistItems.owner })
    .from(checklistItems)
    .where(
      and(
        notInArray(checklistItems.eventUid, uids),
        sql`${checklistItems.owner} like '{"class":%'`,
      ),
    )
    .all()
  for (const { owner } of otherClassOwners) {
    const known = readTaskOwner(owner)
    if (!known || known === "damaged" || !("class" in known)) continue
    const saved = known.class
    if (
      saved.uid?.trim() === copy.uid ||
      sameStartSecond(saved.start, copy.start)
    )
      return readFullList(tx, eventUid, today)
  }

  return placeRows(tx, matched)
}

/**
 * Before a task leaves its list: an undo puts it back at its position, so it needs one.
 * Those that were not found have one list. Gives the date that shows it.
 */
function leaveList(
  tx: Transaction,
  uuid: string,
  today: () => StudentTimetable = memoizedTimetable(tx),
): DateOfTasks | null {
  const row = tx
    .select()
    .from(checklistItems)
    .where(eq(checklistItems.uuid, uuid))
    .get()
  if (!row) return null
  if (row.position === null) {
    const { tasks, byEvent } = loadTasks(tx, today)
    const task = tasks.find(({ item }) => item.uuid === uuid)
    if (!task) return null
    const { place, item } = task
    placeList(
      tx,
      place === "notFound"
        ? tasks.filter((other) => other.place === "notFound")
        : (byEvent.get(item.eventUid) ?? []),
    )
    return place === "personalEvent" ? dateOfTasks(tx, item.eventUid) : null
  }
  const known = readTaskOwner(row.owner)
  if (known === "damaged") return null
  if (known && "personalEvent" in known)
    return hasEvent(tx, known.personalEvent)
      ? dateOfTasks(tx, known.personalEvent)
      : null
  if (known === null)
    return !findClassOwner(tx, row.eventUid) && hasEvent(tx, row.eventUid)
      ? dateOfTasks(tx, row.eventUid)
      : null
  // Null for a task that was on a class, or on nothing: it can go back there.
  return null
}

/**
 * The position of a task at this place of `list`, and the edits of its neighbours when
 * nothing fits there.
 */
function placeAt(list: readonly PlacedTask[], uuid: string, index: number) {
  let position = ""
  const neighbours: StudentEdit[] = []
  for (const task of placeTask(list, uuid, index))
    if (task.id === uuid) position = task.position
    else neighbours.push(makeRoom(task))
  return { position, neighbours }
}

const placeLast = (list: readonly PlacedTask[], uuid: string) =>
  placeAt(list, uuid, list.length)

const hasEvent = (tx: Transaction, eventUid: string): boolean =>
  tx
    .select({ uid: personalEvents.uid })
    .from(personalEvents)
    .where(eq(personalEvents.uid, eventUid))
    .get() !== undefined

const hasTask = (tx: Transaction, uuid: string): boolean =>
  tx
    .select({ uuid: checklistItems.uuid })
    .from(checklistItems)
    .where(eq(checklistItems.uuid, uuid))
    .get() !== undefined

/** The date of the student that showed a task, before the edit that this takes back. */
const dateBefore = new WeakMap<TaskUndo, DateOfTasks>()

function keepDateBefore(undo: TaskUndo, date: DateOfTasks | null): TaskUndo {
  if (date) dateBefore.set(undo, date)
  return undo
}

/** The tasks that were made again, by the id that a screen can still have. */
const madeAgain = new Map<string, string>()

const idNow = (uuid: string): string => madeAgain.get(uuid) ?? uuid

interface TaskOwner {
  uid: string
  owner: RecordFields["task"]["owner"]
  knownClass?: {
    row: StudentClass & PickedClass
    copy: SavedClass
  } | null
}

// A write reads the timetable of its transaction: the one that is kept waits for SQLite to
// tell of a change, which can come later.
function findClassOwner(tx: Transaction, uid: string): TaskOwner | null {
  const row = findPresentClassRow(tx, uid)
  if (!row) return null
  const copy = copyPresentClassRow(tx, row)
  return copy && { uid, owner: { class: copy }, knownClass: { row, copy } }
}

/** An event that shows once. Its id says which date the task is on. */
function findEventOwner(tx: Transaction, uid: string): TaskOwner | null {
  if (!hasEvent(tx, uid)) return null
  refuseManyDates(tx, uid)
  return { uid, owner: { personalEvent: uid } }
}

/**
 * The class that was picked in a list, when it is still as the sheet shows it. No other one
 * is looked for: here are also those that the student hid. The sheet finds it again.
 */
function findPickedClassOwner(tx: Transaction, picked: PickedClass): TaskOwner {
  const now = findPresentClassRow(tx, picked.uid)
  const copy =
    now && isAsShown(picked, now) ? copyPresentClassRow(tx, now) : null
  if (!now || !copy) throw new EventChangedError()
  return {
    uid: picked.uid,
    owner: { class: copy },
    knownClass: { row: now, copy },
  }
}

/** What has a task that the student puts on this class or date. */
function findOwner(
  tx: Transaction,
  target: TaskTarget,
  say: SayMoved,
): TaskOwner {
  if (typeof target !== "string") {
    if (!("zone" in target)) return findPickedClassOwner(tx, target)
    // Never a class that has the same id since: the student saw the event.
    const uid = holdDate(tx, target, say)
    return { uid, owner: { personalEvent: uid } }
  }
  const eventUid = target.trim()
  return (
    // When both have the id, the page of this id shows the class (`useEventDetails`).
    findClassOwner(tx, eventUid) ??
    findEventOwner(tx, eventUid) ?? {
      uid: eventUid,
      // A refresh took the class away while its screen was open: the task is kept, and
      // shows with those that have no class.
      owner: { classId: eventUid },
      knownClass: null,
    }
  )
}

/** Adds a task after those of its class or event, and gives its id. */
export function addTask(target: TaskTarget, text: string): string {
  const uuid = newId()
  editLists((tx, say) => {
    const { uid, owner, knownClass } = findOwner(tx, target, say)
    const { position, neighbours } = placeLast(
      readList(tx, uid, knownClass),
      uuid,
    )
    writeStudentEdits(
      [
        ...neighbours,
        {
          do: "create",
          kind: "task",
          record: uuid,
          fields: { owner, text, position },
        },
      ],
      { tx },
    )
  })
  return uuid
}

/**
 * Puts a task on another class or event, after the tasks already there, with a new
 * `text` when the student changed it too: one edit, taken back at once.
 */
export function attachTask(
  uuid: string,
  target: TaskTarget,
  text?: string,
): TaskUndo {
  let before: DateOfTasks | null = null
  const undo = editLists((tx, say) => {
    // Removed since: no date becomes an event for it, and its text stays in its field.
    if (!hasTask(tx, uuid)) throw new EventChangedError()
    const today = memoizedTimetable(tx)
    before = leaveList(tx, uuid, today)
    const { uid, owner, knownClass } = findOwner(tx, target, say)
    const list = readList(tx, uid, knownClass, today).filter(
      ({ id }) => id !== uuid,
    )
    const { position, neighbours } = placeLast(list, uuid)
    return writeStudentEdits(
      [
        ...neighbours,
        {
          do: "change",
          kind: "task",
          record: uuid,
          fields: {
            owner,
            position,
            ...(text === undefined ? {} : { text }),
          },
        },
      ],
      { tx },
    ).undo
  })
  return keepDateBefore(undo, before)
}

const change = (uuid: string, fields: { text: string } | { done: boolean }) =>
  writeStudentEdits([{ do: "change", kind: "task", record: uuid, fields }])

export const setTaskDone = (uuid: string, done: boolean): TaskUndo =>
  change(idNow(uuid), { done }).undo

/** A task as a screen shows it, and where. */
export interface ShownTask {
  item: ChecklistItem
  target: TaskTarget
}

/**
 * Changes the text of a task. One that another device removed while the student typed is
 * made again under a new id, on its own class, or on its own event when that one shows the
 * date of the screen alone. Throws when neither is there: the text then stays in its field.
 */
export function setTaskText(
  uuid: string,
  text: string,
  shown?: ShownTask,
): TaskUndo {
  const { records, undo } = change(idNow(uuid), { text })
  if (records[0]?.outcome !== "missing") return undo
  if (!shown) throw new EventChangedError()
  return makeTaskAgain(shown, text)
}

/**
 * The same for a date that shows no more: only a task that is still there is changed. False
 * when it is not, and the text is saved nowhere.
 */
export const setTextOfTaskLeft = (uuid: string, text: string): boolean =>
  change(idNow(uuid), { text }).records[0]?.outcome !== "missing"

function makeTaskAgain({ item, target }: ShownTask, text: string): TaskUndo {
  const uuid = newId()
  const undo = editLists((tx) => {
    const found =
      typeof target === "string" || !("zone" in target)
        ? findClassOwner(tx, item.eventUid)
        : isOnlyDate(tx, item.eventUid, target)
          ? findEventOwner(tx, item.eventUid)
          : null
    if (!found) throw new EventChangedError()
    const list = readList(tx, found.uid, found.knownClass)
    const at = Math.min(Math.max(item.order - 1, 0), list.length)
    const { position, neighbours } = placeAt(list, uuid, at)
    return writeStudentEdits(
      [
        ...neighbours,
        {
          do: "create",
          kind: "task",
          record: uuid,
          fields: { owner: found.owner, text, position, done: item.isChecked },
        },
      ],
      { tx },
    ).undo
  })
  madeAgain.set(item.uuid, uuid)
  return undo
}

/** The edits that put `tasks` in this order. */
function planOrder(
  tasks: readonly PlacedTask[],
  order: readonly string[],
): StudentEdit[] {
  let list = [...tasks]
  const present = new Set(list.map(({ id }) => id))
  const target = [
    ...new Set([...order.filter((id) => present.has(id)), ...present]),
  ]
  const positions = new Map<string, string>()
  const moved = new Set<string>()
  const move = (uuid: string, index: number) => {
    moved.add(uuid)
    for (const { id, position } of placeTask(list, uuid, index))
      positions.set(id, position)
    list = list
      .map((task) => ({
        ...task,
        position: positions.get(task.id) ?? task.position,
      }))
      .sort(compareTasks)
  }
  for (const [index, uuid] of target.entries()) {
    const here = list[index]!.id
    if (here === uuid) continue
    // When the next one is right, the student moved this one down.
    if (list[index + 1]?.id === uuid) move(here, target.indexOf(here))
    else move(uuid, index)
  }
  return [...positions].map(([id, position]) =>
    moved.has(id) ? place({ id, position }) : makeRoom({ id, position }),
  )
}

/**
 * Puts the tasks of a class or event in this order. Those it does not name come
 * after. Only the tasks that moved are written, and those that make room for them.
 */
export function reorderTasks(event: string, order: readonly string[]): void {
  editLists((tx) => {
    const edits = planOrder(readList(tx, event.trim()), order.map(idNow))
    if (edits.length > 0) writeStudentEdits(edits, { tx })
  })
}

export function removeTask(shown: string): TaskUndo {
  const uuid = idNow(shown)
  let before: DateOfTasks | null = null
  const undo = editLists((tx) => {
    before = leaveList(tx, uuid)
    return writeStudentEdits([{ do: "delete", kind: "task", record: uuid }], {
      tx,
    }).undo
  })
  return keepDateBefore(undo, before)
}

/**
 * Takes an edit back, unless the date that showed the task shows no more: an event takes
 * its tasks with it when it is deleted, and none comes back without it, or elsewhere.
 * `zone` is the one of the student.
 */
export function undoTaskEdit(undo: TaskUndo, zone: string): void {
  writeStudentEdits(undo, {
    check: (tx) => {
      placeLearned(tx)
      const before = dateBefore.get(undo)
      if (before) refuseOtherDate(tx, before, zone)
    },
  })
}
