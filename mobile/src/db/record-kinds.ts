import { type SQL, sql } from "drizzle-orm"
import type { AnySQLiteColumn, SQLiteTable } from "drizzle-orm/sqlite-core"

import {
  checklistItems,
  classMarks,
  personalEvents,
  subjectOverrides,
  userCalendars,
} from "./schema"

// What a student can edit, under the names of the account (`client-core`,
// `sync/contract/kinds.ts`), and where each field lives in this database.
//
// This app does not depend on `@timecalendar/client-core` yet. Once it does (T58),
// T26 replaces these types by those of the package: `RecordFields` by
// `FieldsByKind`, `RecordKind` by `KindName`, `ItemKind` by `DeletableKind`,
// `CalendarOnServer` by the type of that name. One difference stays: an exam mark
// is "forced" or "dismissed" here, "yes" or "no" in the account. The storage
// translates it.

export type ExamMark = "forced" | "dismissed"

/** A class as it was when the student wrote on it. An older copy may lack fields. */
export type SavedClass = {
  uid?: string | null
  title?: string | null
  titleKey?: string | null
  start?: string | null
  end?: string | null
  location?: string | null
  calendarId?: string | null
  hadTwin?: boolean | null
}

/** What the server knows about a calendar. */
export type CalendarOnServer = {
  id: string
  token: string
  name: string
  schoolName: string | null
  schoolId?: string | null
  lastUpdatedAt: string
  createdAt: string
}

/**
 * The fields of each kind. One that accepts `null` can be cleared, and a missing
 * one was never set.
 */
export interface RecordFields {
  /** Record id: `subscriptionId`, never the id of the server's calendar. */
  calendar: { name: string; visible: boolean; color: string | null }
  /** Record id: the title key. */
  subject: {
    rawTitle: string
    title: string | null
    color: string | null
    emoji: string | null
    note: string | null
    exam: ExamMark | null
    hidden: boolean | null
  }
  /** Record id: the fingerprint of the class. `class` is written once. */
  classMark: {
    class: SavedClass
    hidden: boolean | null
    exam: ExamMark | null
  }
  personalEvent: {
    title: string
    color: string
    /** One field, so that an event never ends before it starts. */
    time: { startsAt: string; endsAt: string }
    location: string | null
    description: string | null
    exam: ExamMark | null
  }
  task: {
    owner:
      | { class: SavedClass }
      /** The class was already gone: only its old id is known. */
      | { classId: string }
      | { personalEvent: string }
    text: string
    done: boolean
    /** A task that has none yet comes after the others. */
    position: string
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
  calendar: { unavailableSince?: string | null }
  subject: { updatedAt?: string }
  classMark: { classUid?: string | null }
  personalEvent: { exportedAt?: string }
  task: {
    /** Its place in its list, from 1, for a task that comes back. */
    order?: number
    /** The ids of that list when the edit was done: unchanged, the place is exact. */
    listAfter?: readonly string[]
    createdAt?: string | null
    updatedAt?: string | null
    deletedAt?: string | null
  }
}

export type RecordKind = keyof RecordFields
/** Created with an id of their own, and deleted. The others are only emptied. */
export type ItemKind = "calendar" | "personalEvent" | "task"

export type Row = Record<string, unknown>
export type Fields = Record<string, unknown>

/** Is there a personal event with this id? Only a task of an older build asks. */
type HasEvent = (uid: string) => boolean

interface FieldColumns {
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
// item, and an account only knows the trimmed one.
const ID_PADDING = " \t\n\r"
export const trimmedId = (column: AnySQLiteColumn): SQL<string> =>
  sql<string>`trim(${column}, ${ID_PADDING})`

const column = (name: string): FieldColumns => ({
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

const time: FieldColumns = {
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
  read: (row) => readJsonObject(row.class),
  write: (value) => ({ class: canonicalJson(value) }),
}

type TaskOwner = RecordFields["task"]["owner"]

const owner: FieldColumns = {
  read: (row, hasEvent) => {
    const saved = readJsonObject(row.owner)
    if (saved) return saved
    const uid = (row.eventUid as string).trim()
    return hasEvent(uid) ? { personalEvent: uid } : { classId: uid }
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
      visible: column("visible"),
      color: column("color"),
    },
    neverCleared: new Set(["name", "visible"]),
    details: ["unavailableSince"],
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
      exam: column("exam"),
      hidden: column("hidden"),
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
      hidden: column("hidden"),
      exam: column("exam"),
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
      exam: column("exam"),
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
      done: column("isChecked"),
      position: column("position"),
    },
    standIns: { done: () => false },
    neverCleared: new Set(["owner", "text", "done", "position"]),
    details: ["order", "createdAt", "updatedAt", "deletedAt"],
  },
}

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
