import { type SQL, sql } from "drizzle-orm"
import type { AnySQLiteColumn, SQLiteTable } from "drizzle-orm/sqlite-core"

import {
  checklistItems,
  classMarks,
  personalEvents,
  subjectOverrides,
  userCalendars,
} from "./schema"

// What a student can edit, under the names of the cloud sync design ("The six
// kinds"), and where each field lives in this database. `client-core` gives the
// contract; this file only maps it to columns.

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
    time: { start: string; end: string }
    location: string | null
    description: string | null
  }
  task: {
    /** The copy of a class, or the id of a personal event. */
    owner: SavedClass | string
    text: string
    done: boolean
    /** Null for a task that has none yet: it comes after the others. */
    position: string | null
  }
}

/** Columns that are not fields: this device or the server fills them. */
export interface RecordDetails {
  calendar: {
    id: string
    token: string
    schoolName: string | null
    schoolId: string | null
    lastUpdatedAt: string
    createdAt: string
    unavailableSince?: string | null
  }
  subject: { updatedAt?: string }
  classMark: { classUid?: string | null }
  personalEvent: { exportedAt?: string }
  task: {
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

interface FieldColumns {
  read: (row: Row) => unknown
  write: (value: unknown) => Row
}

interface KindTable {
  table: SQLiteTable
  id: AnySQLiteColumn
  idColumn: string
  fields: Readonly<Record<string, FieldColumns>>
  /** Never null: the column needs a value. */
  required: ReadonlySet<string>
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

const time: FieldColumns = {
  read: (row) => ({ start: row.startsAt, end: row.endsAt }),
  write: (value) => {
    const { start, end } = value as RecordFields["personalEvent"]["time"]
    return { startsAt: start, endsAt: end }
  },
}

const classCopy: FieldColumns = {
  read: (row) => readJsonObject(row.class),
  write: (value) => ({ class: canonicalJson(value) }),
}

const owner: FieldColumns = {
  read: (row) =>
    readJsonObject(row.ownerClass) ?? (row.eventUid as string).trim(),
  write: (value) =>
    typeof value === "string"
      ? { eventUid: value.trim(), ownerClass: null }
      : {
          // Readers of today, and an older build, still look a task up by id.
          eventUid: (value as SavedClass).uid ?? "",
          ownerClass: canonicalJson(value),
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
    required: new Set(["name", "visible"]),
    details: [
      "id",
      "token",
      "schoolName",
      "schoolId",
      "lastUpdatedAt",
      "createdAt",
      "unavailableSince",
    ],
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
    required: new Set(["rawTitle"]),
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
    required: new Set(["class"]),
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
    },
    required: new Set(["title", "color", "time"]),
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
    required: new Set(["owner", "text", "done"]),
    details: ["createdAt", "updatedAt", "deletedAt"],
  },
}

export type FieldState = "cleared" | "unset"

export const readFieldStates = (row: Row): Record<string, FieldState> =>
  (readJsonObject(row.fieldStates) ?? {}) as Record<string, FieldState>

/** The fields of a row: null for a cleared one, missing for one never set. */
export function readFields(kind: RecordKind, row: Row): Fields {
  const states = readFieldStates(row)
  const fields: Fields = {}
  for (const [name, field] of Object.entries(KIND_TABLES[kind].fields)) {
    const value = field.read(row)
    if (value === null) {
      if (states[name] === "cleared") fields[name] = null
    } else if (states[name] !== "unset") fields[name] = value
  }
  return fields
}

export const readDetails = (kind: RecordKind, row: Row): Row =>
  Object.fromEntries(
    KIND_TABLES[kind].details.map((name) => [name, row[name] ?? null]),
  )
