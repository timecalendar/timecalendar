import {
  type ClassRule,
  findClass,
  indexTimetable,
  type SavedClass,
} from "@timecalendar/client-core/classes"
import { useSyncExternalStore } from "react"

import {
  calendarEvents,
  checklistItems,
  db,
  inArray,
  personalEvents,
  sql,
  subscribeToTableChanges,
  trackTableChanges,
  userCalendars,
} from "@/db"
import { recordUnknownError } from "@/firebase"

import { ID_PADDING } from "./owner-uid"
import { type Reader, readTimetable, type StudentTimetable } from "./timetable"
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
   * the place it has there, from 1.
   */
  item: ChecklistItem
  place: TaskPlace
  /** The class as it was. Null for an event, and when only its id was kept. */
  savedClass: SavedClass | null
  position: string | null
}

type EventRow = typeof personalEvents.$inferSelect

export interface TaskBook {
  /**
   * Every task of the database. The id of one that was not found may be the one of
   * another class today: use `byEvent` to put tasks on classes.
   */
  tasks: readonly Task[]
  /** Those of each class and event, in the order the student gave them. */
  byEvent: ReadonlyMap<string, readonly Task[]>
  /** The classes and the events that have tasks, read in the same moment. */
  classRows: readonly (typeof calendarEvents.$inferSelect)[]
  eventRows: readonly EventRow[]
}

type Row = typeof checklistItems.$inferSelect
type Owner =
  | { class: SavedClass }
  | { personalEvent: string }
  | { classId: string }

type Place = Pick<Task, "place" | "savedClass"> & { eventUid: string }

function readOwner(text: string | null): Owner | null {
  if (text === null) return null
  try {
    return JSON.parse(text) as Owner | null
  } catch {
    return null
  }
}

function locate(
  row: Row,
  events: ReadonlySet<string>,
  timetable: () => StudentTimetable,
): Place {
  const id = row.eventUid.trim()
  const owner = readOwner(row.owner)
  const lost: Place = { eventUid: id, place: "notFound", savedClass: null }
  if (owner && "class" in owner) {
    const savedClass = owner.class
    const match = findClass(savedClass, timetable().index)
    return match
      ? { eventUid: match.events[0]!.uid.trim(), place: match.rule, savedClass }
      : { ...lost, savedClass }
  }
  if (owner && "classId" in owner) return lost
  const eventUid = owner?.personalEvent ?? id
  if (events.has(eventUid)) return { ...lost, eventUid, place: "personalEvent" }
  // No owner yet: as the version that wrote it, until `saveTaskOwners` ran.
  return !owner && timetable().classes.has(id) ? { ...lost, place: "id" } : lost
}

const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0)

/**
 * `order` is what an older version shows and changes, and the write function keeps it
 * in line with the positions, one list for each stored id. When the school recreated
 * a class, its tasks come from several of these lists: the positions order them.
 */
function sortTasks(tasks: readonly Task[], rows: ReadonlyMap<string, Row>) {
  const lists = new Set(
    tasks.map(({ item }) => rows.get(item.uuid)!.eventUid.trim()),
  )
  const byOrder = (a: Task, b: Task) =>
    a.item.order - b.item.order || compare(a.item.uuid, b.item.uuid)
  const byPosition = (a: Task, b: Task) =>
    a.position === null || b.position === null
      ? Number(a.position === null) - Number(b.position === null)
      : compare(a.position, b.position)
  return [...tasks]
    .sort((a, b) =>
      lists.size > 1 ? byPosition(a, b) || byOrder(a, b) : byOrder(a, b),
    )
    .map((task, index) => ({
      ...task,
      item: { ...task.item, order: index + 1 },
    }))
}

// The tasks of one class have the same copy, and a tick changes none of them.
let found:
  | { timetable: StudentTimetable; places: Map<string, Place> }
  | undefined

function locateOnce(row: Row, events: ReadonlySet<string>): Place {
  // The timetable is only read when a task needs it.
  if (!row.owner?.startsWith('{"class":'))
    return locate(row, events, readTimetable)
  const timetable = readTimetable()
  if (found?.timetable !== timetable) found = { timetable, places: new Map() }
  let place = found.places.get(row.owner)
  if (!place) {
    place = locate(row, events, () => timetable)
    found.places.set(row.owner, place)
  }
  return place
}

/** Reads and finds every task. `readTasks` keeps the answer. */
export function loadTasks(reader: Reader = db): TaskBook {
  const rows = reader.select().from(checklistItems).all()
  const eventRows: EventRow[] =
    rows.length === 0 ? [] : reader.select().from(personalEvents).all()
  const events = new Set(eventRows.map(({ uid }) => uid.trim()))
  const located = rows.map((row): Task => {
    const { eventUid, place, savedClass } = locateOnce(row, events)
    return {
      item: { ...rowToChecklistItem(row), eventUid },
      place,
      savedClass,
      position: row.position,
    }
  })
  const groups = new Map<string, Task[]>()
  for (const task of located) {
    if (task.place === "notFound") continue
    const group = groups.get(task.item.eventUid)
    if (group) group.push(task)
    else groups.set(task.item.eventUid, [task])
  }
  const byUuid = new Map(rows.map((row) => [row.uuid, row]))
  const byEvent = new Map(
    [...groups].map(([uid, group]) => [uid, sortTasks(group, byUuid)]),
  )
  return {
    tasks: [
      ...[...byEvent.values()].flat(),
      ...located.filter(({ place }) => place === "notFound"),
    ],
    byEvent,
    classRows:
      byEvent.size === 0
        ? []
        : reader
            .select()
            .from(calendarEvents)
            .where(
              inArray(sql`trim(${calendarEvents.uid}, ${ID_PADDING})`, [
                ...byEvent.keys(),
              ]),
            )
            .all(),
    eventRows: eventRows.filter(({ uid }) => byEvent.has(uid.trim())),
  }
}

const TABLES = [checklistItems, calendarEvents, personalEvents, userCalendars]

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
 * How many tasks will be on no class once this calendar is removed. The question that
 * removes it opens even when they cannot be read.
 */
export function countTasksOnlyOn(calendarId: string): number {
  try {
    const { classes, calendars } = readTimetable()
    const onIt = readTasks().tasks.filter(
      ({ place, item }) =>
        (place === "id" || typeof place === "number") &&
        classes.get(item.eventUid)?.calendarId === calendarId,
    )
    if (onIt.length === 0) return 0
    const others = indexTimetable(
      [...classes.values()].filter((one) => one.calendarId !== calendarId),
      calendars.filter(({ id }) => id !== calendarId),
    )
    return onIt.filter(({ savedClass }) => !findClass(savedClass, others))
      .length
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
