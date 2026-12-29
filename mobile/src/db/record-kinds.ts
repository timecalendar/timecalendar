import type { SavedClass } from "@timecalendar/client-core/classes"
import type {
  CalendarOnServer,
  DeletableKind,
  FieldsByKind,
  KindName,
} from "@timecalendar/client-core/sync"
import { type SQL, sql } from "drizzle-orm"
import type { AnySQLiteColumn, SQLiteTable } from "drizzle-orm/sqlite-core"

import {
  checklistItems,
  classMarks,
  dateMarks,
  personalEvents,
  subjectOverrides,
  userCalendars,
} from "./schema"

// What a student can edit, and where each field lives in this database. The names
// and the values are those of an account (`client-core`, `sync/contract/kinds.ts`),
// except an exam mark: "forced" or "dismissed" here, "yes" or "no" there.
// sync-records.ts and sync-operations.ts translate it.

export type { CalendarOnServer, SavedClass }

export type ExamMark = "forced" | "dismissed"

export type TaskOwner =
  | Exclude<FieldsByKind["task"]["owner"], { class: unknown }>
  | { class: SavedClass }

/** Where this device differs: a copy that an older version saved may lack fields. */
interface FieldsHere {
  exam: ExamMark | null
  class: SavedClass
  owner: TaskOwner
}

export type RecordKind = KindName

/**
 * The fields of each kind. One that accepts `null` can be cleared, and a missing
 * one was never set. The id of a calendar is its `subscriptionId`, never the one of
 * the server's calendar.
 */
export type RecordFields = {
  [Kind in RecordKind]: {
    [Field in keyof FieldsByKind[Kind]]: Field extends keyof FieldsHere
      ? FieldsHere[Field]
      : FieldsByKind[Kind][Field]
  }
}

/** Without one of them, an item cannot be created. */
export interface RequiredFields {
  calendar: "name" | "visible"
  personalEvent: "title" | "color" | "time"
  task: "owner" | "text"
}

/** Columns that only this device knows. */
export interface RecordDetails {
  calendar: { unavailableSince?: string | null; awaitingClasses?: boolean }
  subject: { updatedAt?: string }
  classMark: { classUid?: string | null }
  personalEvent: { exportedAt?: string }
  task: {
    /** Its place among the tasks that have no position, for one that comes back. */
    order?: number
    createdAt?: string | null
    updatedAt?: string | null
    deletedAt?: string | null
    /**
     * Its class may still arrive with a calendar: only the id is kept, and the owner
     * is given later. `{ classId }` would say that the class is gone.
     */
    owner?: null
  }
  dateMark: Record<never, never>
}

/** Created with an id of their own, and deleted. The others are only emptied. */
export type ItemKind = DeletableKind

export type Row = Record<string, unknown>
export type Fields = Record<string, unknown>

/** Does this id open a personal event? Only a task of an older build asks. */
type HasEvent = (uid: string) => boolean

interface FieldColumns {
  /** Whether a value of an account, other than null, can be kept in the columns. */
  accepts: (value: unknown) => boolean
  read: (row: Row, hasEvent: HasEvent) => unknown
  write: (value: unknown) => Row
}

interface KindTable {
  table: SQLiteTable
  id: AnySQLiteColumn
  idColumn: string
  fields: Readonly<Record<string, FieldColumns>>
  /** The value a column holds when nobody gave one, for a column that needs one. */
  standIns?: Readonly<Record<string, (row: Row) => unknown>>
  /** Fields that always have a value once they are set. */
  neverCleared: ReadonlySet<string>
  details: readonly string[]
}

// Imported ids can carry blanks around them ("  pers-1  "). They name the same
// item, and an account only knows the trimmed one. Exactly what `trim()` removes: an id
// is trimmed in both languages, and SQLite alone only removes spaces.
export const ID_PADDING =
  "\t\n\v\f\r \u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000\ufeff"
export const trimmedId = (column: AnySQLiteColumn): SQL<string> =>
  sql<string>`trim(${column}, ${ID_PADDING})`

/** The series that a changed date names, written as in `personal_events_part_of_idx`. */
export const eventOfPartOf = (column: AnySQLiteColumn): SQL<string> =>
  sql<string>`(${column} ->> 'event')`

const isText = (value: unknown) => typeof value === "string"
const isYesOrNo = (value: unknown) => typeof value === "boolean"
const isExamMark = (value: unknown) =>
  value === "forced" || value === "dismissed"

const column = (
  name: string,
  accepts: FieldColumns["accepts"] = isText,
): FieldColumns => ({
  accepts,
  read: (row) => row[name] ?? null,
  write: (value) => ({ [name]: value }),
})

/** JSON with sorted keys: two equal values always give the same text. */
export const canonicalJson = (value: unknown): string =>
  JSON.stringify(value, (_, inner: unknown) =>
    inner !== null && typeof inner === "object" && !Array.isArray(inner)
      ? Object.fromEntries(
          Object.entries(inner).sort(([a], [b]) => (a < b ? -1 : 1)),
        )
      : inner,
  )

/** The object behind a JSON column, null for none and for a damaged one. */
export function readJsonObject(value: unknown): Row | null {
  if (typeof value !== "string") return null
  try {
    const parsed: unknown = JSON.parse(value)
    return parsed !== null &&
      typeof parsed === "object" &&
      !Array.isArray(parsed)
      ? (parsed as Row)
      : null
  } catch {
    return null
  }
}

const CLASS_TEXTS = [
  "uid",
  "title",
  "titleKey",
  "start",
  "end",
  "location",
  "calendarId",
] as const

const isClassCopy = (saved: unknown): saved is SavedClass => {
  if (saved === null || typeof saved !== "object" || Array.isArray(saved))
    return false
  const copy = saved as Row
  const { hadTwin } = copy
  if (hadTwin != null && typeof hadTwin !== "boolean") return false
  // A loop: a student can have a thousand of them, read at each edit.
  for (const name of CLASS_TEXTS)
    if (copy[name] != null && typeof copy[name] !== "string") return false
  return true
}

/** With two of them, nothing says which one is right. */
function isTaskOwner(saved: Row): boolean {
  const [name, another] = ["class", "personalEvent", "classId"].filter(
    (variant) => variant in saved,
  )
  if (name === undefined || another !== undefined) return false
  if (name === "class") return isClassCopy(saved.class)
  const id = saved[name]
  // An event always has an id. A class can be without one, and its task shows none.
  return typeof id === "string" && (name === "classId" || id.trim() !== "")
}

/**
 * The copy of a class behind a mark. A damaged one is not an absent one: the id beside
 * it may be the one of another class today, so it finds nothing.
 */
export function readClassCopy(text: unknown): SavedClass | "damaged" | null {
  if (text == null) return null
  const saved = readJsonObject(text)
  return saved && isClassCopy(saved) ? saved : "damaged"
}

/** One without an id or a start gives way to a new copy when the class is marked again. */
export const isUsableCopy = (copy: unknown): boolean => {
  const { uid, start } = (copy ?? {}) as SavedClass
  return !!uid?.trim() && !Number.isNaN(Date.parse(start ?? ""))
}

/** The owner of a task, in the same way. */
export function readTaskOwner(text: unknown): TaskOwner | "damaged" | null {
  if (text == null) return null
  const saved = readJsonObject(text)
  return saved && isTaskOwner(saved) ? (saved as TaskOwner) : "damaged"
}

const INSTANT =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/u

/**
 * One text per instant. The range queries compare these columns as text, and an
 * account writes the same instant with or without its milliseconds.
 */
function toStoredInstant(value: unknown): unknown {
  if (typeof value !== "string" || !INSTANT.test(value)) return value
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : date.toISOString()
}

const isInstant = (value: unknown) =>
  typeof value === "string" && !Number.isNaN(Date.parse(value))

const isObject = (value: unknown): value is Row =>
  value !== null && typeof value === "object" && !Array.isArray(value)

/**
 * Any object, also one of a later version: the reading says whether it is understood. A
 * rule that this version refused would be lost at the next edit of the event.
 */
const anyObject = (name: string): FieldColumns => ({
  accepts: isObject,
  read: (row) => readJsonObject(row[name]),
  write: (value) => ({ [name]: value === null ? null : JSON.stringify(value) }),
})

/** The date that a mark is about, in two columns. */
const date: FieldColumns = {
  accepts: (value) =>
    isObject(value) && isText(value.event) && isText(value.day),
  read: ({ event, day }) => (event == null ? null : { event, day }),
  write: (value) => {
    const { event, day } = value as RecordFields["dateMark"]["date"]
    return { event, day }
  },
}

const time: FieldColumns = {
  accepts: (value) =>
    isObject(value) && isInstant(value.startsAt) && isInstant(value.endsAt),
  read: ({ startsAt, endsAt }) => ({
    startsAt: toStoredInstant(startsAt),
    endsAt: toStoredInstant(endsAt),
  }),
  write: (value) => {
    const { startsAt, endsAt } = value as RecordFields["personalEvent"]["time"]
    return {
      startsAt: toStoredInstant(startsAt),
      endsAt: toStoredInstant(endsAt),
    }
  },
}

const classCopy: FieldColumns = {
  accepts: isClassCopy,
  read: (row) => {
    const saved = readClassCopy(row.class)
    return saved === "damaged" ? null : saved
  },
  write: (value) => ({ class: canonicalJson(value) }),
}

const owner: FieldColumns = {
  accepts: (value) => isObject(value) && isTaskOwner(value),
  read: (row, hasEvent) => {
    const saved = readTaskOwner(row.owner)
    if (saved && saved !== "damaged") return saved
    const uid = (row.eventUid as string).trim()
    return !saved && hasEvent(uid) ? { personalEvent: uid } : { classId: uid }
  },
  write: (value) => {
    const task = value as TaskOwner
    // Readers of today, and an older build, look a task up by this id.
    const eventUid =
      "personalEvent" in task
        ? task.personalEvent.trim()
        : "classId" in task
          ? task.classId
          : (task.class.uid ?? "")
    return {
      eventUid,
      owner: canonicalJson(
        "personalEvent" in task ? { personalEvent: eventUid } : task,
      ),
    }
  },
}

export const KIND_TABLES: Readonly<Record<RecordKind, KindTable>> = {
  calendar: {
    table: userCalendars,
    id: userCalendars.subscriptionId,
    idColumn: "subscriptionId",
    fields: {
      name: column("name"),
      visible: column("visible", isYesOrNo),
      color: column("color"),
    },
    neverCleared: new Set(["name", "visible"]),
    details: ["unavailableSince", "awaitingClasses"],
  },
  subject: {
    table: subjectOverrides,
    id: subjectOverrides.normalizedKey,
    idColumn: "normalizedKey",
    fields: {
      rawTitle: column("rawTitle"),
      title: column("customTitle"),
      color: column("customColor"),
      emoji: column("emoji"),
      note: column("note"),
      exam: column("exam", isExamMark),
      hidden: column("hidden", isYesOrNo),
    },
    standIns: { rawTitle: (row) => row.normalizedKey },
    neverCleared: new Set(["rawTitle"]),
    details: ["updatedAt"],
  },
  classMark: {
    table: classMarks,
    id: classMarks.key,
    idColumn: "key",
    fields: {
      class: classCopy,
      hidden: column("hidden", isYesOrNo),
      exam: column("exam", isExamMark),
    },
    neverCleared: new Set(["class"]),
    details: ["classUid"],
  },
  personalEvent: {
    table: personalEvents,
    id: personalEvents.uid,
    idColumn: "uid",
    fields: {
      title: column("title"),
      color: column("color"),
      time,
      location: column("location"),
      description: column("description"),
      exam: column("exam", isExamMark),
      repeat: anyObject("repeat"),
      partOf: anyObject("partOf"),
    },
    neverCleared: new Set(["title", "color", "time"]),
    details: ["exportedAt"],
  },
  task: {
    table: checklistItems,
    id: checklistItems.uuid,
    idColumn: "uuid",
    fields: {
      owner,
      text: column("content"),
      done: column("isChecked", isYesOrNo),
      position: column("position"),
    },
    standIns: { done: () => false },
    neverCleared: new Set(["owner", "text", "done", "position"]),
    details: ["order", "createdAt", "updatedAt", "deletedAt"],
  },
  dateMark: {
    table: dateMarks,
    id: dateMarks.id,
    idColumn: "id",
    fields: { date, hidden: column("hidden", isYesOrNo) },
    neverCleared: new Set(["date", "hidden"]),
    details: [],
  },
}

/** Emptied, never deleted: an edit of one that has no row yet writes it. */
export const NATURAL_KINDS: ReadonlySet<RecordKind> = new Set([
  "subject",
  "classMark",
  "dateMark",
])

export type FieldState = "cleared" | "unset"

/** What `field_states` says, without what an older build made untrue since. */
export function readFieldStates(
  kind: RecordKind,
  row: Row,
): Record<string, FieldState> {
  const { fields, standIns } = KIND_TABLES[kind]
  return Object.fromEntries(
    Object.entries(readJsonObject(row.fieldStates) ?? {}).filter(
      ([name, state]) => {
        const value = fields[name]?.read(row, () => false)
        return state === "unset"
          ? value === standIns?.[name]?.(row)
          : value === null
      },
    ),
  ) as Record<string, FieldState>
}

/** The fields of a row: null for a cleared one, missing for one never set. */
export function readFields(
  kind: RecordKind,
  row: Row,
  hasEvent: HasEvent,
): Fields {
  const states = readFieldStates(kind, row)
  const fields: Fields = {}
  for (const [name, field] of Object.entries(KIND_TABLES[kind].fields)) {
    if (states[name] === "unset") continue
    const value = field.read(row, hasEvent)
    if (value !== null || states[name] === "cleared") fields[name] = value
  }
  return fields
}

export const readDetails = (kind: RecordKind, row: Row): Row =>
  Object.fromEntries(
    KIND_TABLES[kind].details.map((name) => [name, row[name] ?? null]),
  )

/** The columns of what the server says. One it leaves out keeps its value. */
export const serverColumns = ({
  name,
  ...calendar
}: Partial<CalendarOnServer>): Row => ({ ...calendar, serverName: name })
