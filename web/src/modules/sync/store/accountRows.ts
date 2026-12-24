import {
  type AnyRecord,
  isKnownKind,
  type Json,
  type KindName,
  type LocalRecord,
  type OfferedText,
  type QueueRow,
  type RecordRef,
} from "@timecalendar/client-core/sync"
import {
  type MetaRow,
  staysInBrowser,
  type TimetableRow,
} from "../../calendar/store/workspaceRows"

// The rows of an account's own database. An item is kept in the form of the
// account, with the kinds and the fields that this version does not know. A
// timetable comes from the school, not from the account.

/** What only this browser knows of an item. Never sent. */
export type LocalPart = {
  /** Of a calendar. */
  position?: number
  lastSyncedAt?: string
  missingAt?: string | null
  token?: string
  schoolId?: string | null
  schoolName?: string | null
  /** Of a subject: a key is stored, never computed from another one. */
  key?: string
  /** The id of the class, for a mark known by its id alone. */
  uid?: string
}

export type RecordRow = LocalRecord & { key: string; local?: LocalPart }

type Keyed<T> = T & { key: string }

type RecordTables = { [K in KindName]: RecordRow }

export type AccountRows = RecordTables & {
  /** The kinds of a newer version. */
  otherKinds: RecordRow
  queue: QueueRow & { order: number }
  /** The revision, and the parts of a snapshot that are one value. */
  state: { key: StateKey; value: unknown }
  downloaded: Keyed<{ record: AnyRecord }>
  offers: Keyed<{ offer: OfferedText }>
  /** The copy set aside. */
  aside: RecordRow
  timetables: TimetableRow
  meta: MetaRow
}
/** `closed` says how the account ends here: no screen can edit it any more. */
export type StateKey =
  | "revision"
  | "memory"
  | "download"
  | "setAside"
  | "closed"

/**
 * What becomes of an account that this browser no longer shows: `erase` with
 * what was given to it, `putBack` to have again what was here before, or `hold`
 * until its owner comes back, because somebody else signed in.
 */
export type Ending = "erase" | "putBack" | "hold"
export type AccountTable = keyof AccountRows

const KIND_TABLES = {
  calendar: true,
  subject: true,
  classMark: true,
  personalEvent: true,
  task: true,
  otherKinds: true,
} as const satisfies Record<KindName | "otherKinds", true>

/** The tables of what the student did, one per kind. */
export type RecordTable = keyof typeof KIND_TABLES
export const RECORD_TABLES = Object.keys(KIND_TABLES) as RecordTable[]

const TABLE_KEYS = {
  calendar: "key",
  subject: "key",
  classMark: "key",
  personalEvent: "key",
  task: "key",
  otherKinds: "key",
  queue: "id",
  state: "key",
  downloaded: "key",
  offers: "key",
  aside: "key",
  timetables: "token",
  meta: "key",
} as const satisfies Record<AccountTable, string>
export const ACCOUNT_TABLES = Object.keys(TABLE_KEYS) as AccountTable[]

/** The schema for Dexie: the key of each table. */
export const ACCOUNT_SCHEMA: Record<string, string> = TABLE_KEYS

export const accountKeyOf = (table: AccountTable, row: object) =>
  (row as Record<string, unknown>)[TABLE_KEYS[table]] as string

export const tableOf = (kind: string): RecordTable =>
  isKnownKind(kind) ? kind : "otherKinds"

export const recordKey = ({ kind, record }: RecordRef) =>
  JSON.stringify([kind, record])

/** Whether an item is never sent: no account can take its key. */
export const isOfThisBrowser = ({ kind, record }: RecordRef) =>
  kind === "classMark" && staysInBrowser(record)

export const toRecord = ({
  kind,
  record,
  fields,
  calendar,
}: RecordRow): LocalRecord => ({
  kind,
  record,
  fields,
  ...(calendar !== undefined && { calendar }),
})

/** Whether two values are the same JSON. */
export const isSame = (a: unknown, b: unknown) =>
  a === b || JSON.stringify(a) === JSON.stringify(b)

export type JsonFields = Record<string, Json>
