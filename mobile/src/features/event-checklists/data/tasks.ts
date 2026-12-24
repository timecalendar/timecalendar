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
  checklistItems,
  db,
  ID_PADDING,
  inArray,
  personalEvents,
  readTaskOwner,
  sql,
  subscribeToTableChanges,
  type TaskOwner,
  trackTableChanges,
  userCalendars,
} from "@/db"
import { recordUnknownError } from "@/firebase"

import {
  copyPresentClass,
  type Reader,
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

function readOwner(row: Row): Owner {
  const id = row.eventUid.trim()
  const known = readTaskOwner(row.owner)
  // The id beside a damaged copy may be the one of another class today.
  if (known === "damaged")
    return { owner: { classId: id }, place: "notFound", savedClass: null }
  if (known && "class" in known) {
    const rule = findClass(known.class, readTimetable().index)?.rule
    return { owner: known, place: rule ?? "notFound", savedClass: known.class }
  }
  // No owner yet: as the page of this id, until `saveTaskOwners` ran.
  const copy = known ? null : copyPresentClass(readTimetable(), id)
  return copy
    ? { owner: { class: copy }, place: "id", savedClass: null }
    : {
        owner: known ?? { personalEvent: id },
        place: "personalEvent",
        savedClass: null,
      }
}

// The tasks of one class have the same copy, and a tick changes none of them.
let copies: { index: Index; owners: Map<string, Owner> } | undefined

function readOwnerOnce(row: Row): Owner {
  // The timetable is only read when a task needs it.
  if (!row.owner?.startsWith('{"class":')) return readOwner(row)
  const { index } = readTimetable()
  if (copies?.index !== index) copies = { index, owners: new Map() }
  let owner = copies.owners.get(row.owner)
  if (!owner) {
    owner = readOwner(row)
    copies.owners.set(row.owner, owner)
  }
  return owner
}

/**
 * Its place when it has no position: after the others, in the order of an older
 * version. `saveTaskPositionsAtStart` gives one to each task, so this only shows when
 * it failed.
 */
const placeOf = ({ position, order }: Row): string =>
  position ?? `~${String(Math.max(order, 0)).padStart(16, "0")}`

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

/** Reads and finds every task. `readTasks` keeps the answer. */
export function loadTasks(reader: Reader = db): TaskBook {
  const rows = reader.select().from(checklistItems).all()
  const eventRows: EventRow[] =
    rows.length === 0 ? [] : reader.select().from(personalEvents).all()
  const tasks = rows.map((row): Found => ({
    ...readOwnerOnce(row),
    id: row.uuid,
    position: placeOf(row),
    row,
  }))
  const needsClasses = tasks.some(({ owner }) => "class" in owner)
  const matched = matchTasks(
    tasks,
    needsClasses ? readTimetable().index : NO_CLASSES,
    eventRows.map(({ uid }) => ({ id: uid.trim() })),
  )

  const groups = new Map<string, Found[]>()
  for (const { events, tasks: own } of matched.classes) {
    const uid = events[0].uid.trim()
    groups.set(uid, [...(groups.get(uid) ?? []), ...own])
  }
  for (const [uid, own] of matched.personalEvents)
    groups.set(uid, [...(groups.get(uid) ?? []), ...own])
  const byEvent = new Map(
    [...groups].map(([uid, own]) => [
      uid,
      own.sort(compareTasks).map(toTask(uid)),
    ]),
  )
  return {
    tasks: [
      ...[...byEvent.values()].flat(),
      ...matched.withoutOwner.map(toTask(null)),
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
