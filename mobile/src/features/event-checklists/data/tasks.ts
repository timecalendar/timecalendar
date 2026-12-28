import {
  type ClassRule,
  findClass,
  indexTimetable,
  type SavedClass,
} from "@timecalendar/client-core/classes"
import { compareTasks, matchTasks } from "@timecalendar/client-core/tasks"
import { useSyncExternalStore } from "react"

import {
  calendarEvents,
  type CalendarClassRow,
  and,
  classColumns,
  classEventId,
  preferredClass,
  checklistItems,
  dateMarks,
  db,
  getTaskOrder,
  ID_PADDING,
  inArray,
  personalEvents,
  readTaskOwner,
  sql,
  subscribeToTableChanges,
  type TaskOrder,
  type TaskOwner,
  trackTableChanges,
  userCalendars,
} from "@/db"
import { type EventDate, eventKey } from "@/features/calendar/data/event-date"
import {
  firstDates,
  type PersonalEventRow,
  withMarks,
} from "@/features/personal-events/data"
import { recordUnknownError } from "@/firebase"

import {
  copyPresentClass,
  displayIdOf,
  type Reader,
  indexStudentClasses,
  loadTimetable,
  readTimetable,
  type StudentTimetable,
} from "./timetable"
import { type ChecklistItem, rowToChecklistItem } from "./types"

// Which class or event each task is on today. The answer is made once for the whole
// app, after a change of the database, and every screen reads that same answer.

/**
 * How a task was found: the rule of `findClass`, its event of the student, or the id
 * alone for a task that has no owner yet.
 */
export type TaskPlace = ClassRule | "personalEvent" | "id" | "notFound"

export interface Task {
  /**
   * Its `eventUid` is the class or event of today when there is one, and its `order`
   * the place it has there, from 1. Those that were not found have one list.
   */
  item: ChecklistItem
  place: TaskPlace
  /** The class as it was. Null for an event, and when only its id was kept. */
  savedClass: SavedClass | null
  position: string | null
}

export interface TaskBook {
  /**
   * Every task of the database. The id of one that was not found may be the one of
   * another class today: use `byEvent` to put tasks on classes.
   */
  tasks: readonly Task[]
  /** Those of each class and event, in the order the student gave them. */
  byEvent: ReadonlyMap<string, readonly Task[]>
  /**
   * Those that each date shows, by its `eventKey`. The tasks of a series are on its first
   * date that still shows, a changed one included, and on no other. Without a series, it
   * is `byEvent`.
   */
  byDate: ReadonlyMap<string, readonly Task[]>
  /**
   * The classes and the events that have tasks, read in the same moment. The tasks of an
   * event that repeats are on its first date that still shows.
   */
  classRows: readonly CalendarClassRow[]
  eventRows: readonly PersonalEventRow[]
}

type Row = typeof checklistItems.$inferSelect

type Index = StudentTimetable["index"]

interface Owner {
  owner: TaskOwner
  place: TaskPlace
  savedClass: SavedClass | null
}

/** The task as the shared rules read it. */
interface Found extends Owner {
  id: string
  position: string
  row: Row
}

const NO_CLASSES: Index = indexTimetable([], [])

function readOwner(row: Row, today: () => StudentTimetable): Owner {
  const id = row.eventUid.trim()
  const known = readTaskOwner(row.owner)
  // The id beside a damaged copy may be the one of another class today.
  if (known === "damaged")
    return { owner: { classId: id }, place: "notFound", savedClass: null }
  if (known && "class" in known) {
    const rule = findClass(known.class, today().index)?.rule
    return { owner: known, place: rule ?? "notFound", savedClass: known.class }
  }
  // No owner yet: as the page of this id, until `saveTaskOwners` ran.
  const copy = known ? null : copyPresentClass(today(), id)
  return copy
    ? { owner: { class: copy }, place: "id", savedClass: null }
    : {
        owner: known ?? { personalEvent: id },
        place: "personalEvent",
        savedClass: null,
      }
}

// The tasks of one class have the same copy, and a tick changes none of them.
const copies = new WeakMap<Index, Map<string, Owner>>()

function readOwnerOnce(row: Row, today: () => StudentTimetable): Owner {
  // The timetable is only read when a task needs it.
  if (!row.owner?.startsWith('{"class":')) return readOwner(row, today)
  const { index } = today()
  let owners = copies.get(index)
  if (!owners) copies.set(index, (owners = new Map()))
  let owner = owners.get(row.owner)
  if (!owner) {
    owner = readOwner(row, today)
    owners.set(row.owner, owner)
  }
  return owner
}

/** Without a position it comes after the others, in the order of an older version. */
const placeOf = ({ position, order }: Row): string =>
  position ?? `~${String(Math.max(order, 0)).padStart(16, "0")}`

const compareText = (a: string, b: string): number =>
  a < b ? -1 : a > b ? 1 : 0

const byInteger = (a: Found, b: Found): number =>
  a.row.order - b.row.order || compareText(a.id, b.id)

/**
 * The list of a class or an event as the version before sorted it: by `order`, except
 * a class that the school made again. Its tasks come from several lists, and each one
 * has an `order` of its own.
 */
function compareAsBefore(tasks: readonly Found[]): typeof byInteger {
  const lists = new Set(tasks.map(({ row }) => row.eventUid.trim()))
  return lists.size === 1
    ? byInteger
    : (a, b) => compareText(a.position, b.position) || byInteger(a, b)
}

const toTask =
  (eventUid: string | null) =>
  ({ row, place, savedClass }: Found, rank: number): Task => ({
    item: {
      ...rowToChecklistItem(row),
      ...(eventUid !== null && { eventUid }),
      order: rank + 1,
    },
    place: eventUid === null ? "notFound" : place,
    savedClass,
    position: row.position,
  })

/** The tasks of the event that is opened come first, then those of its series. */
function tasksByDate(
  byEvent: TaskBook["byEvent"],
  shown: ReadonlyMap<string, EventDate | null>,
): TaskBook["byDate"] {
  if (shown.size === 0) return byEvent
  const byDate = new Map<string, readonly Task[]>()
  for (const uid of [...byEvent.keys()].sort()) {
    const date = shown.has(uid) ? shown.get(uid) : { uid }
    if (!date) continue
    const own = byEvent.get(uid) ?? []
    const others = byDate.get(eventKey(date)) ?? []
    byDate.set(
      eventKey(date),
      date.uid === uid ? [...own, ...others] : [...others, ...own],
    )
  }
  return byDate
}

/**
 * Reads and finds every task. `readTasks` keeps the answer. With "integer", each list
 * has the order that the version before showed.
 */
export function loadTasks(
  reader: Reader = db,
  order: TaskOrder = getTaskOrder(),
  today: () => StudentTimetable = readTimetable,
): TaskBook {
  const rows = reader.select().from(checklistItems).all()
  const stored = withMarks(
    rows.length === 0 ? [] : reader.select().from(personalEvents).all(),
    reader,
  )
  const tasks = rows.map((row): Found => ({
    ...readOwnerOnce(row, today),
    id: row.uuid,
    position: placeOf(row),
    row,
  }))
  const needsClasses = tasks.some(({ owner }) => "class" in owner)
  const matched = matchTasks(
    tasks,
    needsClasses ? today().index : NO_CLASSES,
    stored.rows.map(({ uid }) => ({ id: uid.trim() })),
  )

  const groups = new Map<string, Found[]>()
  for (const { events, tasks: own } of matched.classes) {
    const uid = displayIdOf(events[0])
    groups.set(uid, [...(groups.get(uid) ?? []), ...own])
  }
  for (const [uid, own] of matched.personalEvents)
    groups.set(uid, [...(groups.get(uid) ?? []), ...own])
  const byEvent = new Map(
    [...groups].map(([uid, own]) => [
      uid,
      own
        .sort(order === "integer" ? compareAsBefore(own) : compareTasks)
        .map(toTask(uid)),
    ]),
  )
  const first = firstDates(stored)
  const withoutOwner =
    order === "integer"
      ? [...matched.withoutOwner].sort(byInteger)
      : matched.withoutOwner
  return {
    tasks: [...[...byEvent.values()].flat(), ...withoutOwner.map(toTask(null))],
    byEvent,
    byDate: tasksByDate(byEvent, first.shown),
    classRows:
      byEvent.size === 0
        ? []
        : reader
            .select(classColumns)
            .from(calendarEvents)
            .where(
              and(
                preferredClass,
                inArray(sql`trim(${classEventId}, ${ID_PADDING})`, [
                  ...byEvent.keys(),
                ]),
              ),
            )
            .all(),
    eventRows: first.rows.filter(({ uid }) => byEvent.has(uid.trim())),
  }
}

const TABLES = [
  checklistItems,
  calendarEvents,
  personalEvents,
  dateMarks,
  userCalendars,
]

let revision: (() => number) | undefined
let known: { revision: number; book: TaskBook } | undefined

/**
 * Every task with its class of today, read again only when something changed. Never
 * call it while a screen draws: use `useTasks`.
 */
export function readTasks(): TaskBook {
  revision ??= trackTableChanges(TABLES)
  const now = revision()
  if (known?.revision !== now) known = { revision: now, book: loadTasks() }
  return known.book
}

/**
 * The same from the database itself, for a read without a screen: `readTasks` only
 * knows of a change once the database told it.
 */
export function loadTasksOfNow(): TaskBook {
  let timetable: StudentTimetable | undefined
  return loadTasks(undefined, undefined, () => (timetable ??= loadTimetable()))
}

/**
 * How many tasks will be on no class once this calendar is removed. The question that
 * removes it opens even when they cannot be read.
 */
export function countTasksOnlyOn(calendarId: string): number {
  try {
    const timetable = readTimetable()
    const { classes, calendars, sources } = timetable
    const onIt = readTasks().tasks.filter(
      ({ place, item }) =>
        (place === "id" || typeof place === "number") &&
        classes.get(item.eventUid)?.calendarId === calendarId,
    )
    if (onIt.length === 0) return 0
    const others = indexStudentClasses(
      sources.filter((one) => one.calendarId !== calendarId),
      calendars.filter(({ id }) => id !== calendarId),
    )
    return onIt.filter(
      ({ savedClass, item }) =>
        !findClass(
          savedClass ?? copyPresentClass(timetable, item.eventUid),
          others,
        ),
    ).length
  } catch (error) {
    recordUnknownError(error, "event-checklists/count-on-calendar")
    return 0
  }
}

export interface TasksSnapshot extends TaskBook {
  ready: boolean
  error: Error | undefined
}

const NOTHING_YET: TasksSnapshot = {
  tasks: [],
  byEvent: new Map(),
  byDate: new Map(),
  classRows: [],
  eventRows: [],
  ready: false,
  error: undefined,
}

let snapshot = NOTHING_YET
const listeners = new Set<() => void>()
let disconnect: (() => void) | undefined

function refresh(): void {
  try {
    const book = readTasks()
    if (snapshot.tasks === book.tasks && snapshot.error === undefined) return
    snapshot = { ...book, ready: true, error: undefined }
  } catch (error) {
    recordUnknownError(error, "event-checklists/read")
    // The tasks already shown stay on screen.
    snapshot = { ...snapshot, ready: true, error: error as Error }
  }
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  if (!disconnect) {
    disconnect = subscribeToTableChanges(TABLES, refresh)
    refresh()
  }
  return () => {
    listeners.delete(listener)
    if (listeners.size > 0) return
    disconnect?.()
    disconnect = undefined
  }
}

const getSnapshot = (): TasksSnapshot => snapshot

/** Every task with its class of today, kept up to date. */
export function useTasks(): TasksSnapshot {
  return useSyncExternalStore(subscribe, getSnapshot)
}
