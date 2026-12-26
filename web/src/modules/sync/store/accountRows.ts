import {
  type AnyRecord,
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

/** A line that a page wrote before `restored` existed has no such field. */
type StoredOffer = Omit<OfferedText, "restored"> &
  Partial<Pick<OfferedText, "restored">>

export const toOffer = ({
  offer,
}: Pick<AccountRows["offers"], "offer">): OfferedText => ({
  restored: false,
  ...offer,
})

type RecordTables = { [K in KindName]: RecordRow }

export type AccountRows = RecordTables & {
  /** The kinds without a table: those of a newer version. */
  otherKinds: RecordRow
  queue: QueueRow & { order: number }
  /** The revision, and the parts of a snapshot that are one value. */
  state: { key: StateKey; value: unknown }
  downloaded: Keyed<{ record: AnyRecord }>
  offers: Keyed<{ offer: StoredOffer }>
  /** The copy set aside. */
  aside: RecordRow
  timetables: TimetableRow
  meta: MetaRow
}
export type StateKey =
  | "revision"
  | "memory"
  | "download"
  | "setAside"
  | "status"
  | "notAdded"
  | "ownCopy"

/**
 * How an account is in this browser. `joining` until the student said what to do
 * with the calendar of before: the screens show it and cannot edit it. Then
 * `open`. At its end, `erase` when that calendar went to the account, and
 * `putBack` when it did not: the student has it again. With `copyBack` a copy of the
 * account itself takes its place.
 */
export type Ending = "erase" | "putBack" | "copyBack"
export type AccountStatus = "joining" | "open" | Ending
export type AccountTable = keyof AccountRows

const KIND_TABLES = {
  calendar: true,
  subject: true,
  classMark: true,
  personalEvent: true,
  task: true,
  dateMark: true,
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
  dateMark: "key",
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

export const accountKeyOf = (table: AccountTable, row: object) =>
  (row as Record<string, unknown>)[TABLE_KEYS[table]] as string

const isRecordTable = (kind: string): kind is RecordTable =>
  Object.hasOwn(KIND_TABLES, kind)

export const tableOf = (kind: string): RecordTable =>
  isRecordTable(kind) ? kind : "otherKinds"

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
