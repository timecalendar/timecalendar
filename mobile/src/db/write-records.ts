import {
  KINDS,
  type QueueRow,
  type RecordRef,
  type SyncMemory,
  type SyncOperation,
} from "@timecalendar/client-core/sync"
import { and, eq, getTableColumns, inArray, sql } from "drizzle-orm"
import type { ExpoSQLiteDatabase } from "drizzle-orm/expo-sqlite"
import type { SQLiteTable } from "drizzle-orm/sqlite-core"

import { invalidateCalendarSyncEtag } from "@/storage"

import { copiesBeforeRemoval } from "./class-removal"
import { recomputePreferredClasses } from "./class-rows"
import {
  type CalendarOnServer,
  canonicalJson,
  type Fields,
  type FieldState,
  isUsableCopy,
  type ItemKind,
  KIND_TABLES,
  NATURAL_KINDS,
  readDetails,
  readFields,
  readFieldStates,
  readJsonObject,
  type RecordDetails,
  type RecordFields,
  type RecordKind,
  type RequiredFields,
  type Row,
  serverColumns,
} from "./record-kinds"
import { emptyEveryTable } from "./reset"
import {
  calendarEvents,
  checklistItems,
  syncUnknown,
  userCalendars,
} from "./schema"
import { createStatements, type Statements } from "./statements"
import {
  findUnknown,
  hasUnknown,
  isKnown,
  isUnknown,
  keepUnknown,
  REQUIRED,
  splitFields,
  takeFromUnknown,
} from "./sync-unknown"

/** A transaction that is open. The database itself is not one. */
export type Transaction = Parameters<
  Parameters<ExpoSQLiteDatabase["transaction"]>[0]
>[0]

/** The database, or a transaction. */
export type Writer = Pick<
  ExpoSQLiteDatabase,
  "delete" | "insert" | "select" | "update"
>

/** What the server knows of a calendar. Null when it no longer has it. */
type OnServer<K extends RecordKind> = K extends "calendar"
  ? { calendar: CalendarOnServer | null }
  : { calendar?: never }

type Create<K extends ItemKind> = {
  do: "create"
  kind: K
  /** Its id, from `newId()`, or computed when an offered text is restored. */
  record: string
  /** Leave out a field that nobody filled: `null` says it was emptied. */
  fields: Pick<RecordFields[K], RequiredFields[K] & keyof RecordFields[K]> &
    Partial<RecordFields[K]>
  details?: RecordDetails[K]
  /**
   * An undo brings this item back, and knows what its deletion did. An account that
   * can have the deletion needs a new id for it: the result gives the id used. The
   * tasks restored in the same call follow their event.
   */
  deletion?: Deletion
  /**
   * What an account sent for this item and this version has no column for, in the
   * words of the account. Only `undo` gives it: a new id would lose it.
   */
  unknown?: Fields
  /**
   * The device makes this item by itself, such as the copy of a series for one of its
   * dates. An account receives it without a time, so it only fills what the item does
   * not have there. An item that is here gets the fields that it never had, and an undo
   * leaves it. What the student types in it is a "change" of its own, in the same call.
   *
   * It throws for an id whose deletion waits for the account. It would bring the item
   * back everywhere: give another id.
   */
  isRepair?: K extends "calendar" ? never : true | undefined
} & OnServer<K>

type Change<K extends RecordKind> = {
  do: "change"
  kind: K
  record: string
  /** Only what the student changed. `null` clears. */
  fields: Partial<RecordFields[K]>
  details?: RecordDetails[K]
  /**
   * The device repairs something, such as positions that have no room left. Nobody
   * typed it: the item keeps its date, an account receives it without a time, and an
   * undo leaves it. A field that the student types in the same call is theirs, whichever
   * edit comes first.
   */
  isRepair?: true | undefined
  /**
   * These fields were compared with what the screen showed, and only name what the student
   * changed. So `null` was emptied by them, also where this item never had a value: an
   * account could otherwise fill it with an old one from another device.
   */
  isCompared?: true | undefined
} & Partial<OnServer<K>> &
  (K extends "classMark"
    ? { shown?: ShownMarks | undefined }
    : { shown?: never })

/**
 * What the class showed before the edit, for each mark that the edit names:
 * `hidden` and `exam` of its `MarkedClass` (`matchClassMarks`).
 *
 * The rule for T10: a change of a mark goes to every record of the class, in one
 * call, and each edit carries the same `shown`. A record that had no value then goes
 * back to what the class showed. Without it, it goes back to an emptied mark, which
 * hides that of the other records. It cannot go back to "never set": an account may
 * already have the edit.
 */
type ShownMarks = {
  [K in "exam" | "hidden"]?: RecordFields["classMark"][K] | undefined
}

type Delete<K extends ItemKind> = { do: "delete"; kind: K; record: string }

/**
 * One thing the student did: an `Edit` of `client-core`, plus `details`.
 *
 * - "create" of an id that is already there changes that item: a gesture made
 *   twice writes one item.
 * - "create" of a calendar that is already there, with another calendar of the
 *   server, adds it again: the server no longer had the first one. Its name, its
 *   colour and its classes stay, it is shown, and nothing takes this back (D05).
 * - "change" writes a subject or a mark that has no row yet, when it gives all
 *   that the row needs. It never brings back an item that was deleted: the result
 *   says "missing".
 * - `null` on a mark (`hidden`, `exam`) empties it even when nobody had set it: it
 *   must win over an older mark of the same class. So does `null` on `repeat` and
 *   `partOf`, which are read together by every device. On any other field that was never
 *   filled, it is an empty form field and changes nothing, unless the edit `isCompared`.
 * - "delete" of a personal event deletes its tasks, and that of a calendar
 *   removes its classes.
 */
export type StudentEdit =
  | { [K in ItemKind]: Create<K> | Delete<K> }[ItemKind]
  | { [K in RecordKind]: Change<K> }[RecordKind]

/** A write nobody made by hand, in the same shapes, and some of its own. */
export type DeviceWrite =
  | StudentEdit
  | {
      /** What the server says about a calendar, found by the server's id. */
      do: "describeCalendar"
      calendarId: string
      calendar?: Partial<Omit<CalendarOnServer, "id">>
      /** The name the student sees. Leave it out when an account holds one. */
      name?: string
      unavailableSince?: string | null
      awaitingClasses?: boolean
      subscriptionId?: string
    }
  /** Gives what waits in every copy its place (sync-unknown.ts). */
  | { do: "placeLearned" }
  /** Empties every table that belongs to one server. */
  | { do: "empty" }

export interface WriteResult {
  /** One per write, in order. */
  records: {
    /**
     * The id really used. It can differ from the one asked for a "create": the
     * calendar was already here, or a restored item needed a new id.
     */
    record: string
    outcome: "saved" | "unchanged" | "missing"
  }[]
  /**
   * The edits that take this call back, and nothing else. Give them all to one call,
   * and keep the ids it returns. They write once, and nothing in the account of another
   * person. Nothing for the deletion of a calendar: no screen offers it, and its classes
   * are gone.
   */
  undo: StudentEdit[]
}

export interface WriteOptions {
  /**
   * Joins a transaction that is already open. When the call fails, all of it is
   * undone, even if the caller goes on. An undo that is played in it can be played again,
   * since nothing says whether that transaction is saved: for an undo, use `check`.
   */
  tx?: Transaction
  now?: Date
  /**
   * Writes whose target row is already known not to exist before this call (e.g.
   * checked once per table in `putAll`). Only honored for device writes when
   * `sync_unknown` is empty.
   */
  knownAbsent?: ReadonlySet<DeviceWrite>
}

export interface EditOptions extends WriteOptions {
  /**
   * Looks at the database in the transaction of the edits, before the first one. When it
   * throws, nothing is written, and an undo can still be played.
   */
  check?: (tx: Transaction) => void
}

type Outcome = WriteResult["records"][number] & { undo?: StudentEdit[] }

/** An edit reduced to the fields that really change. */
export interface ReducedEdit {
  do: "create" | "change" | "delete"
  kind: RecordKind
  record: string
  /** Empty for a deletion. */
  fields: Fields
  calendar?: CalendarOnServer | null | undefined
  isRepair?: true | undefined
  /** What this version does not know of an item that an undo brings back. */
  unknown?: Fields | undefined
}

/** What a deletion did beside the item, for its undo. */
export interface Deletion {
  /** What the phone remembered of its account. */
  memory: SyncMemory | null
  /** The account can have it: it wins there for ever. */
  isRecorded: boolean
  /** Those that it took from the queue. Each names its item. */
  rows: readonly QueueRow[]
  /** Give the offers back, with the item that was deleted itself. */
  offers: readonly SyncOperation[]
}

const WITHOUT_ACCOUNT: Deletion = {
  memory: null,
  isRecorded: false,
  rows: [],
  offers: [],
}

/** What an account adds inside these functions (account-hooks.ts). */
export interface AccountHooks {
  /**
   * Runs before each edit of the student that changes something, in the same
   * transaction. `rows` holds the item as it is, if it exists, and the tasks of an
   * event that is deleted: that is one edit. Gives what a deletion did.
   */
  beforeEdit?: (
    edit: ReducedEdit,
    context: {
      tx: Transaction
      statements: Statements
      now: string
      rows: readonly { kind: RecordKind; row: Row }[]
    },
  ) => Deletion | undefined
  /**
   * How an undo brings an item back. It can put back what the deletion took. `isNew`
   * when it cannot be as before: its id is taken, or its event has another one now.
   */
  bringBack?: (
    item: RecordRef & { isNew: boolean },
    deletion: Deletion,
    context: Pick<Context, "tx" | "statements" | "now">,
  ) => BroughtBack
  /** Whose account the phone holds, null when it holds none. */
  readPerson?: (context: Pick<Context, "tx" | "statements">) => string | null
  /** Whether the phone still has the account of the deletion, or still none. */
  isSameAccount?: (
    deletion: Deletion,
    context: Pick<Context, "tx" | "statements">,
  ) => boolean
}

export interface BroughtBack {
  /** The id that the item gets. */
  record: string
  /** Nothing happened since the deletion: there is no edit to tell an account. */
  isAsBefore: boolean
}

/** What the phone knows of an edit that takes another one back. */
interface Undo {
  /** Whose account the phone held. */
  person: string | null
  /** The item, under the id that it got once the undo is played. */
  record: string
  isPlayed: boolean
}

/**
 * Beside the edits and not in them: a screen holds them for a few seconds, then gives
 * back the same objects.
 */
const undos = new WeakMap<DeviceWrite, Undo>()

/** What a query needs: where it runs, and those already prepared. */
type Queries = Pick<Context, "statements"> & { tx: Writer }

interface Context {
  tx: Transaction
  statements: Statements
  now: string
  byStudent: boolean
  hooks: AccountHooks
  /** The ids of what came back, by kind and former id. */
  restored: Map<string, string>
  /** The fields that the student changed in this call, by kind and id. No repair wins. */
  typed: Map<string, Fields>
  /** The undos that this call plays. */
  played: Map<DeviceWrite, Undo>
  /** Shared across shallow Context copies: whether a calendar mutation requires refreshing `calendar_events.is_preferred`. */
  preferredDirty: { current: boolean }
  /** Device writes already verified absent before this call. */
  knownAbsent?: ReadonlySet<DeviceWrite> | undefined
}

function flushPreferredClasses(context: Context): void {
  if (!context.preferredDirty.current) return
  recomputePreferredClasses(context.tx)
  context.preferredDirty.current = false
}

interface FixedColumnSpec {
  readonly key: string
  readonly isBoolean: boolean
  readonly nullableBoolean: boolean
  readonly isPlainScalar: boolean
  readonly fallback: unknown
}

const FIXED_COLUMNS_CACHE = new WeakMap<
  SQLiteTable,
  readonly FixedColumnSpec[]
>()

function fixedColumnsOf(table: SQLiteTable): readonly FixedColumnSpec[] {
  let specs = FIXED_COLUMNS_CACHE.get(table)
  if (specs !== undefined) return specs
  specs = Object.entries(getTableColumns(table)).map(([key, col]) => {
    const isBoolean = col.dataType === "boolean"
    const nullableBoolean = isBoolean && !col.notNull
    const isPlainScalar = col.dataType === "string" || col.dataType === "number"
    const fallback = col.hasDefault
      ? isBoolean
        ? col.default == null
          ? null
          : col.default
            ? 1
            : 0
        : col.default
      : null
    return { key, isBoolean, nullableBoolean, isPlainScalar, fallback }
  })
  FIXED_COLUMNS_CACHE.set(table, specs)
  return specs
}

interface CompiledFixedInsert {
  run: (values: Row) => void
}

interface DrizzlePreparedInternals {
  stmt?: { executeSync?: (params: unknown[]) => unknown }
  query?: { params?: readonly unknown[] }
  logger?: { constructor?: { name?: string } }
}

/**
 * Single cached full-column prepared INSERT per record kind: skips dynamic
 * `shape()` key building and avoids preparing one statement per optional-column
 * subset. Nullable booleans use a raw placeholder with `null | 0 | 1` so Drizzle's
 * SQLiteBoolean encoder never coerces `null` to `0`.
 */
function insertFixed(context: Context, kind: RecordKind, values: Row): void {
  const { table } = KIND_TABLES[kind]
  const compiled = context.statements.reuse<CompiledFixedInsert>(
    `insert fixed ${kind}`,
    () => {
      const specs = fixedColumnsOf(table)
      const placeholders: Row = {}
      for (let i = 0; i < specs.length; i += 1) {
        const spec = specs[i]!
        placeholders[spec.key] = spec.nullableBoolean
          ? sql`${sql.placeholder(spec.key)}`
          : sql.placeholder(spec.key)
      }
      const prepared = context.tx.insert(table).values(placeholders).prepare()
      const internal = prepared as unknown as DrizzlePreparedInternals
      const queryParams = internal.query?.params
      const executeSync = internal.stmt?.executeSync
      const isNoopLogger =
        internal.logger === undefined ||
        internal.logger.constructor?.name === "NoopLogger"

      // Fast path when Drizzle's ExpoSQLitePreparedQuery exposes the underlying
      // native statement and placeholder order: resolve encoders once per
      // transaction instead of walking Drizzle's entity prototype chain per
      // column per row. Falls back to `prepared.run()` if internals differ.
      if (
        isNoopLogger &&
        typeof executeSync === "function" &&
        Array.isArray(queryParams) &&
        queryParams.length === specs.length
      ) {
        const byKey = new Map(specs.map((spec) => [spec.key, spec]))
        const compiledParams: {
          key: string
          isBoolean: boolean
          fallback: unknown
          encode: ((value: unknown) => unknown) | undefined
        }[] = []
        let allResolved = true
        for (let i = 0; i < queryParams.length; i += 1) {
          const entry = queryParams[i] as {
            name?: unknown
            value?: { name?: unknown }
            encoder?: { mapToDriverValue?: (value: unknown) => unknown }
          }
          const name =
            typeof entry?.name === "string"
              ? entry.name
              : typeof entry?.value?.name === "string"
                ? entry.value.name
                : undefined
          const spec = name !== undefined ? byKey.get(name) : undefined
          if (spec === undefined) {
            allResolved = false
            break
          }
          const encoder = entry?.encoder
          const encode =
            !spec.isBoolean &&
            !spec.isPlainScalar &&
            typeof encoder?.mapToDriverValue === "function"
              ? (value: unknown) =>
                  value === null ? null : encoder.mapToDriverValue!(value)
              : undefined
          compiledParams.push({
            key: spec.key,
            isBoolean: spec.isBoolean,
            fallback: spec.fallback,
            encode,
          })
        }
        if (allResolved) {
          const stmt = internal.stmt!
          const len = compiledParams.length
          const bound = Array.from<unknown>({ length: len })
          return {
            run(row: Row) {
              for (let i = 0; i < len; i += 1) {
                const param = compiledParams[i]!
                const raw = row[param.key]
                if (raw === undefined) {
                  bound[i] = param.fallback
                } else if (param.isBoolean) {
                  bound[i] = raw === null ? null : raw ? 1 : 0
                } else if (param.encode !== undefined) {
                  bound[i] = param.encode(raw)
                } else {
                  bound[i] = raw
                }
              }
              stmt.executeSync!(bound)
            },
          }
        }
      }

      return {
        run(row: Row) {
          const params: Row = {}
          for (let i = 0; i < specs.length; i += 1) {
            const spec = specs[i]!
            const raw = row[spec.key]
            if (raw === undefined) params[spec.key] = spec.fallback
            else if (spec.nullableBoolean)
              params[spec.key] = raw === null ? null : raw ? 1 : 0
            else params[spec.key] = raw
          }
          prepared.run(params)
        },
      }
    },
  )
  compiled.run(values)
}

function initialFieldStates(kind: RecordKind): Record<string, FieldState> {
  if (kind === "task") return { done: "unset" }
  if (kind === "subject") return { rawTitle: "unset" }
  return {}
}

/** An app writes these with a meaning of their own, also when they are empty. */
const NOT_IN_A_FORM: ReadonlySet<string> = new Set([
  "exam",
  "hidden",
  "repeat",
  "partOf",
])

/** An edit can name an item with blanks. Those of a task are a part of its id. */
const cleanId = (kind: RecordKind, record: string): string =>
  kind === "task" ? record : record.trim()

const idOf = (kind: RecordKind, record: string): string => {
  // A title key can be "": a class without a name.
  const id = cleanId(kind, record)
  if (id === "" && kind !== "subject")
    throw new TypeError(`Empty id for a ${kind}`)
  return id
}

function findRow(
  { tx, statements }: Queries,
  kind: RecordKind,
  id: string,
): Row | undefined {
  const { table, id: column } = KIND_TABLES[kind]
  const [row]: Row[] = statements
    .reuse(`find ${kind}`, () =>
      tx
        .select()
        .from(table)
        .where(eq(column, sql.placeholder("id")))
        .prepare(),
    )
    .all({ id })
  return row
}

const isClassId = ({ tx, statements }: Queries, uid: string): boolean =>
  statements
    .reuse("find class", () =>
      tx
        .select({ uid: calendarEvents.uid })
        .from(calendarEvents)
        .where(eq(calendarEvents.uid, sql.placeholder("uid")))
        .limit(1)
        .prepare(),
    )
    .all({ uid }).length > 0

const fieldsOf = (context: Queries, kind: RecordKind, row: Row): Fields =>
  readFields(
    kind,
    row,
    (uid) =>
      findRow(context, "personalEvent", uid) !== undefined &&
      // On the same id, a page shows the class.
      !isClassId(context, uid),
  )

/**
 * Pure structural equality matching `canonicalJson(left) === canonicalJson(right)`
 * for JSON-like record field values (primitives, plain objects ignoring key order
 * and `undefined` properties, arrays treating `undefined` slots as `null`).
 */
export function sameJsonValue(left: unknown, right: unknown): boolean {
  if (left === right) return true
  if (
    left === null ||
    right === null ||
    typeof left !== "object" ||
    typeof right !== "object"
  ) {
    return false
  }
  const leftIsArray = Array.isArray(left)
  if (leftIsArray !== Array.isArray(right)) return false
  if (leftIsArray) {
    const a = left as readonly unknown[]
    const b = right as readonly unknown[]
    if (a.length !== b.length) return false
    for (let i = 0; i < a.length; i += 1) {
      const av = a[i] === undefined ? null : a[i]
      const bv = b[i] === undefined ? null : b[i]
      if (!sameJsonValue(av, bv)) return false
    }
    return true
  }
  const a = left as Record<string, unknown>
  const b = right as Record<string, unknown>
  let aCount = 0
  for (const key in a) {
    if (!Object.hasOwn(a, key)) continue
    const av = a[key]
    if (av === undefined) continue
    aCount += 1
    if (!Object.hasOwn(b, key) || !sameJsonValue(av, b[key])) return false
  }
  let bCount = 0
  for (const key in b) {
    if (!Object.hasOwn(b, key)) continue
    if (b[key] !== undefined) bCount += 1
  }
  return aCount === bCount
}

/** The columns to write for the fields that really change, and their old values. */
function diff(
  context: Context,
  kind: RecordKind,
  { row, states }: { row?: Row; states: Record<string, FieldState> },
  fields: Fields,
  edit: Save,
) {
  const shown: Fields = (edit.do === "change" && edit.shown) || {}
  const { fields: columns, neverCleared } = KIND_TABLES[kind]
  // The owner of a task that has none yet costs a search among the events: only when
  // the edit names it.
  const known = !row
    ? {}
    : "owner" in fields
      ? fieldsOf(context, kind, row)
      : readFields(kind, row, () => false)
  const nextStates = { ...states }
  const patch: Row = {}
  const before: Fields = {}
  const isNewItem = !row && !NATURAL_KINDS.has(kind)

  const fieldNames = Object.keys(fields)
  for (let i = 0; i < fieldNames.length; i += 1) {
    const name = fieldNames[i]!
    const value = fields[name]
    if (value === undefined) continue
    const column = columns[name]
    if (!column) throw new TypeError(`Unknown field ${kind}.${name}`)
    if (value === null) {
      if (neverCleared.has(name))
        throw new TypeError(`${kind}.${name} cannot be cleared`)
      // An empty form field that was never filled is not an edit. A new item is
      // given its nulls: an undo brings back what the student had emptied. A repair
      // comes from no form: a field that it fills is filled, also with nothing.
      const isFormField =
        context.byStudent &&
        !edit.isRepair &&
        !(edit.do === "change" && edit.isCompared) &&
        !isNewItem &&
        !NOT_IN_A_FORM.has(name)
      if (known[name] === null || (isFormField && !(name in known))) continue
      Object.assign(patch, column.write(null))
      nextStates[name] = "cleared"
    } else {
      const stored = column.write(value)
      if (row !== undefined) {
        // As it will be read: one instant can be written in two ways.
        const next = column.read(stored, () => false)
        if (sameJsonValue(next, known[name])) {
          // Until now it was a guess, that a new event with this id would change.
          // Kept here, and nothing to tell: the owner is the same.
          // But an account that names the id alone knows no more than this phone.
          if (
            name === "owner" &&
            row.owner === null &&
            (context.byStudent || !("classId" in (value as Row)))
          )
            Object.assign(patch, stored)
          continue
        }
        // A reply (even the one that removed a calendar) can still have
        // just the old id. It cannot improve a usable copy of that class.
        if (
          name === "owner" &&
          !context.byStudent &&
          known.owner &&
          "classId" in (value as Row)
        ) {
          const saved = known.owner as RecordFields["task"]["owner"]
          if (
            "class" in saved &&
            isUsableCopy(saved.class) &&
            saved.class.uid?.trim() === (value as Row).classId
          )
            continue
        }
        // Written once, except over a damaged one: marking the class again repairs it.
        if (
          name === "class" &&
          known.class !== undefined &&
          (isUsableCopy(known.class) || !isUsableCopy(value))
        )
          continue
        // The id of a mark is computed from its date.
        if (name === "date" && known.date !== undefined) continue
      }
      Object.assign(patch, stored)
      delete nextStates[name]
    }
    // A task that was never ticked goes back to "not done", a date without a mark to
    // "shown", and a mark that was never set to what the class showed.
    const isOff = name === "done" || (kind === "dateMark" && name === "hidden")
    const unset = isOff ? false : (shown[name] ?? null)
    before[name] = name in known ? known[name] : unset
  }

  const changed = Object.keys(before).length > 0
  // Always written: the row can hold a state that is no longer true.
  if (changed) {
    const keys = Object.keys(nextStates)
    patch.fieldStates =
      keys.length === 0
        ? null
        : keys.length === 1
          ? JSON.stringify(nextStates)
          : canonicalJson(nextStates)
  }
  return { changed, patch, before }
}

/** Columns a new row needs beside the fields the caller gave. */
function newRow(kind: RecordKind, id: string, now: string): Row {
  switch (kind) {
    case "personalEvent":
      return { uid: id, exportedAt: now }
    case "task":
      return {
        uuid: id,
        isChecked: false,
        createdAt: now,
        updatedAt: now,
        fieldStates: canonicalJson({ done: "unset" }),
      }
    case "subject":
      // The key stands in for a name nobody gave.
      return {
        normalizedKey: id,
        rawTitle: id,
        updatedAt: now,
        fieldStates: canonicalJson({ rawTitle: "unset" }),
      }
    case "classMark":
      return { key: id }
    case "dateMark":
      return { id }
    case "calendar":
      // Stand-ins, for a calendar of the account that the server no longer has.
      return {
        subscriptionId: id,
        id,
        token: "",
        lastUpdatedAt: now,
        createdAt: now,
      }
  }
}

const EMPTY_ROW: Readonly<Row> = Object.freeze({})

/** The columns beside the fields: what the server says, then what we know. */
function besideFields(edit: Save, row: Row | undefined, now: string): Row {
  const { calendar } = edit
  const isFilled = row !== undefined && edit.do === "create" && edit.isRepair
  if (calendar === undefined && (isFilled || edit.details === undefined))
    return EMPTY_ROW
  return withoutUndefined({
    ...(calendar && { ...serverColumns(calendar), unavailableSince: null }),
    ...(calendar === null && {
      token: "",
      unavailableSince: row?.unavailableSince ?? now,
    }),
    ...(!isFilled && edit.details),
  })
}

/**
 * The server can replace a calendar behind the same subscription. Its classes
 * follow, except when another row already holds the new one: that row goes, and
 * leaves its classes.
 */
function replaceServerCalendar(tx: Writer, from: string, to: string): void {
  const ids = tx
    .select({ id: userCalendars.subscriptionId })
    .from(userCalendars)
    .where(eq(userCalendars.id, to))
  tx.delete(syncUnknown)
    .where(
      and(eq(syncUnknown.kind, "calendar"), inArray(syncUnknown.record, ids)),
    )
    .run()
  const taken = tx
    .delete(userCalendars)
    .where(eq(userCalendars.id, to))
    .run().changes
  const classes = eq(calendarEvents.userCalendarId, from)
  if (taken > 0) tx.delete(calendarEvents).where(classes).run()
  else
    tx.update(calendarEvents).set({ userCalendarId: to }).where(classes).run()
  invalidateCalendarSyncEtag()
}

const touched = (kind: RecordKind, now: string): Row =>
  kind === "subject" || kind === "task" ? { updatedAt: now } : {}

const withoutUndefined = (row: Row): Row =>
  Object.fromEntries(
    Object.entries(row).filter(([, value]) => value !== undefined),
  )

type CreateEdit = Extract<StudentEdit, { do: "create" }>
type Save = CreateEdit | Extract<StudentEdit, { do: "change" }>

/**
 * The present id of an item: this call can have brought it back under another, and more
 * than once.
 */
function presentId(
  { restored }: Context,
  kind: RecordKind,
  record: string,
): string {
  let id = idOf(kind, record)
  const seen = new Set([id])
  for (;;) {
    const next = restored.get(`${kind} ${id}`)
    // An item can come back under the id that it had.
    if (next === undefined || seen.has(next)) return id
    seen.add(next)
    id = next
  }
}

/**
 * What an undo gives the item that is here again: the account sent the event back without
 * these, as after a restore of its server.
 */
const GIVEN_BACK: ReadonlySet<string> = new Set(["repeat", "partOf"])

/** The deleted item holds a text that the one here does not show. */
function isTextLost(kind: ItemKind, deleted: Fields, here: Fields): boolean {
  const texts: readonly string[] = KINDS[kind].offeredBack
  // An accent can be stored in one or in two characters.
  const show = (value: unknown) => canonicalJson(value).normalize("NFC")
  return texts.some((name) => {
    if (GIVEN_BACK.has(name) && !Object.hasOwn(here, name)) return false
    const text = deleted[name] ?? ""
    return text !== "" && show(text) !== show(here[name] ?? null)
  })
}

/**
 * Null when the item is here again: it stays as the account has it. Only a text that it
 * does not show comes back, in a new item beside it (D02). Nothing on the phone says
 * for sure whether the student typed that text.
 */
function bringBack(
  context: Context,
  edit: CreateEdit,
  deletion: Deletion,
): BroughtBack | null {
  const { hooks, restored } = context
  const { kind } = edit
  const id = idOf(kind, edit.record)
  const row = findRow(context, kind, id)
  if (
    row &&
    (!hooks.bringBack ||
      !isTextLost(kind, edit.fields, fieldsOf(context, kind, row)))
  )
    return null
  const event =
    edit.kind === "task" && "personalEvent" in edit.fields.owner
      ? idOf("personalEvent", edit.fields.owner.personalEvent)
      : null
  const isEventNew =
    event !== null && presentId(context, "personalEvent", event) !== event
  const item = { kind, record: id, isNew: row !== undefined || isEventNew }
  const back = hooks.bringBack?.(item, deletion, context) ?? {
    record: id,
    isAsBefore: true,
  }
  restored.set(`${kind} ${id}`, back.record)
  return back
}

/** The id of the item, and the fields, after an undo that needed new ids. */
function resolveRestored(
  context: Context,
  edit: Save,
): { id: string; fields: Fields } {
  if (context.restored.size === 0)
    return {
      id: idOf(edit.kind, edit.record),
      fields: edit.fields as Fields,
    }
  const fields: Fields = { ...edit.fields }
  if (edit.kind === "task" && edit.fields.owner) {
    const { owner } = edit.fields
    if ("personalEvent" in owner)
      fields.owner = {
        personalEvent: presentId(context, "personalEvent", owner.personalEvent),
      }
  }
  return { id: presentId(context, edit.kind, edit.record), fields }
}

function announce(
  { tx, statements, now, byStudent, hooks }: Context,
  edit: ReducedEdit,
  rows: readonly { kind: RecordKind; row: Row }[],
): Deletion | undefined {
  return byStudent
    ? hooks.beforeEdit?.(edit, { tx, statements, now, rows })
    : undefined
}

/**
 * The student imports the link of a calendar that the server no longer had. An
 * account needs the new link even when no field changes.
 */
const isAddedAgain = ({ byStudent }: Context, edit: Save, row: Row): boolean =>
  byStudent &&
  edit.do === "create" &&
  edit.kind === "calendar" &&
  edit.calendar !== null &&
  edit.calendar.id !== row.id

/** Those that the item never had, not even empty. */
const neverHad = (fields: Fields, had: Fields): Fields =>
  Object.fromEntries(
    Object.entries(fields).filter(([name]) => !Object.hasOwn(had, name)),
  )

const noteTyped = (
  { typed, byStudent }: Context,
  { kind, isRepair }: Save,
  record: string,
  fields: Fields,
): void => {
  const key = `${kind} ${record}`
  if (byStudent && !isRepair) typed.set(key, { ...typed.get(key), ...fields })
}

const hasSameAccount = (context: Context, deletion?: Deletion): boolean =>
  deletion !== undefined &&
  (context.hooks.isSameAccount?.(deletion, context) ?? true)

/**
 * The item is here again, so an undo makes no other one. How it repeats, and what the
 * phone kept for the deleted one without showing it, would be lost: the item here gets
 * the fields that it never had. Nobody typed them now, so it is a repair (D02).
 */
function fillMissing(context: Context, edit: CreateEdit): Outcome {
  const { kind, deletion } = edit
  const ref = { kind, record: idOf(kind, edit.record) }
  const row = findRow(context, kind, ref.record)
  const unchanged: Outcome = { record: ref.record, outcome: "unchanged" }
  if (!row || !hasSameAccount(context, deletion)) return unchanged
  const copy = findUnknown(context, ref)
  const here = readJsonObject(copy?.fields) ?? {}
  const had = { ...fieldsOf(context, kind, row), ...here }
  const fields = neverHad(
    Object.fromEntries(
      Object.entries(edit.fields).filter(([name]) => GIVEN_BACK.has(name)),
    ),
    had,
  )
  const unknown = neverHad(edit.unknown ?? {}, had)
  const isAny = (some: Fields) => Object.keys(some).length > 0
  if (!isAny(fields) && !isAny(unknown)) return unchanged
  if (isAny(unknown)) {
    announce(
      context,
      { do: "change", ...ref, fields: {}, unknown, isRepair: true },
      [{ kind, row }],
    )
    keepUnknown(context, ref, { ...here, ...unknown }, copy?.whole ?? false)
  }
  if (isAny(fields))
    save(context, { do: "change", ...ref, fields, isRepair: true } as Save)
  return { record: ref.record, outcome: "saved", undo: [] }
}

function save(context: Context, edit: Save, noUnknown = false): Outcome {
  const { tx, statements, now, byStudent } = context
  const { kind, isRepair } = edit
  const back =
    edit.do === "create" && edit.deletion
      ? bringBack(context, edit, edit.deletion)
      : undefined
  if (edit.do === "create" && back === null) return fillMissing(context, edit)
  const { id, fields } = resolveRestored(context, edit)
  const { table, id: idColumn, idColumn: idName } = KIND_TABLES[kind]

  const isKnownAbsent =
    !byStudent &&
    (noUnknown || !hasUnknown(context)) &&
    context.knownAbsent?.has(edit) === true
  let row = back || isKnownAbsent ? undefined : findRow(context, kind, id)
  if (
    !row &&
    !isKnownAbsent &&
    edit.do === "create" &&
    edit.kind === "calendar" &&
    edit.calendar
  )
    // The same school calendar added again is the subscription already here.
    row = tx
      .select()
      .from(userCalendars)
      .where(eq(userCalendars.id, edit.calendar.id))
      .get()
  const beside = besideFields(edit, row, now)
  const unknown =
    edit.do === "create" && hasSameAccount(context, edit.deletion)
      ? edit.unknown
      : undefined
  const reduce = (
    action: ReducedEdit["do"],
    record: string,
    before: Fields,
  ): ReducedEdit => ({
    do: action,
    kind,
    record,
    fields: Object.fromEntries(
      Object.keys(before).map((name) => [name, fields[name]]),
    ),
    calendar: edit.calendar,
    isRepair,
  })

  if (!row) {
    const isWhole = REQUIRED[kind].every((name) => fields[name] != null)
    if (edit.do === "change" && !(NATURAL_KINDS.has(kind) && isWhole))
      return { record: id, outcome: "missing" }
    const base = newRow(kind, id, now)
    const states = initialFieldStates(kind)
    const { changed, patch, before } = diff(
      context,
      kind,
      { states },
      fields,
      edit,
    )
    if (!changed && (beside === EMPTY_ROW || Object.keys(beside).length === 0))
      return { record: id, outcome: "unchanged" }
    // The date and its mark leave together, as from the website: with the date alone, an
    // account would show it in the middle of an edit.
    const action = kind === "dateMark" ? "create" : edit.do
    if (byStudent && changed && !back?.isAsBefore)
      announce(context, { ...reduce(action, id, before), unknown }, [])
    if (byStudent) noteTyped(context, edit, id, before)
    if (isKnownAbsent) {
      Object.assign(base, patch, beside)
      insertFixed(context, kind, base)
    } else {
      statements.insert(table, { ...base, ...patch, ...beside })
    }
    if (kind === "calendar") {
      context.preferredDirty.current = true
      invalidateCalendarSyncEtag()
    }
    // Before the copy of an undo: what a column refused stays in it.
    if (!noUnknown && hasUnknown(context))
      takeFromUnknown(context, { kind, record: id }, Object.keys(before))
    if (unknown) keepUnknown(context, { kind, record: id }, unknown, false)
    return {
      record: id,
      outcome: "saved",
      undo:
        isRepair || NATURAL_KINDS.has(kind)
          ? undoChange(edit, id, before)
          : [{ do: "delete", kind: kind as ItemKind, record: id }],
    }
  }

  // The student keeps the subscription they had. An account gives its own id.
  const record =
    kind === "calendar" && byStudent ? ((row[idName] as string) ?? id) : id
  const states = readFieldStates(kind, row)
  const isAgain = isAddedAgain(context, edit, row)
  let wanted = fields
  if (isRepair && edit.do === "create")
    wanted = neverHad(fields, {
      ...readJsonObject(findUnknown(context, { kind, record })?.fields),
      ...fieldsOf(context, kind, row),
    })
  else if (isRepair)
    wanted = neverHad(fields, context.typed.get(`${kind} ${record}`) ?? {})
  // An old name with the time of now would win over a newer one in the account.
  const shownAgain = { visible: true }
  const { changed, patch, before } = diff(
    context,
    kind,
    { row, states },
    isAgain ? shownAgain : wanted,
    edit,
  )
  if (isAgain)
    announce(context, { ...reduce("create", record, {}), fields: shownAgain }, [
      { kind, row },
    ])
  else if (changed)
    announce(context, reduce("change", record, before), [{ kind, row }])
  noteTyped(context, edit, record, before)
  if (kind === "calendar" && beside.id !== undefined && beside.id !== row.id) {
    replaceServerCalendar(tx, row.id as string, beside.id as string)
    context.preferredDirty.current = true
  }

  const update = {
    ...(row[idName] === record ? {} : { [idName]: record }),
    ...patch,
    ...(changed && !isRepair ? touched(kind, now) : {}),
    ...beside,
  }
  if (Object.keys(update).length > 0)
    statements.update(
      table,
      update,
      ...(kind === "calendar"
        ? ([userCalendars.id, row.id] as const)
        : ([idColumn, row[idName]] as const)),
    )
  if (kind === "calendar" && "visible" in patch)
    context.preferredDirty.current = true
  if (
    kind === "calendar" &&
    (isAgain ||
      (beside.token !== undefined && beside.token !== row.token) ||
      (beside.id !== undefined && beside.id !== row.id))
  ) {
    invalidateCalendarSyncEtag()
  }
  takeFromUnknown(context, { kind, record }, Object.keys(before))
  return {
    record,
    outcome: changed || isAgain ? "saved" : "unchanged",
    undo:
      changed && !isAgain
        ? undoChange(
            edit,
            record,
            before,
            isWaiting(row, before) ? { owner: null } : undefined,
          )
        : [],
  }
}

function undoChange(
  edit: Save,
  record: string,
  before: Fields,
  details?: Row,
): StudentEdit[] {
  if (edit.isRepair) return []
  const { kind } = edit
  const { neverCleared } = KIND_TABLES[kind]
  const fields = Object.fromEntries(
    Object.entries(before).filter(
      ([name, value]) => value !== null || !neverCleared.has(name),
    ),
  )
  return Object.keys(fields).length > 0
    ? [
        {
          do: "change",
          kind,
          record,
          fields,
          ...(details && { details }),
        } as StudentEdit,
      ]
    : []
}

/** Its class may still arrive: an undo says so again (`owner` of its details). */
const isWaiting = (row: Row, { owner }: Fields): boolean =>
  row.owner === null && !!owner && "classId" in (owner as Row)

const undoDelete = (
  context: Context,
  kind: "personalEvent" | "task",
  record: string,
  row: Row,
  copy: ReturnType<typeof findUnknown>,
  deletion: Deletion,
): StudentEdit => {
  const fields = fieldsOf(context, kind, row)
  const unknown = readJsonObject(copy?.fields)
  return {
    do: "create",
    kind,
    record,
    fields,
    ...(unknown && { unknown }),
    details: {
      ...readDetails(kind, row),
      ...(isWaiting(row, fields) && { owner: null }),
    },
    deletion,
  } as StudentEdit
}

function remove(
  context: Context,
  { kind, record }: Extract<StudentEdit, { do: "delete" }>,
): Outcome {
  const { tx, typed } = context
  const id = presentId(context, kind, record)
  const { table, id: idColumn } = KIND_TABLES[kind]
  const row = findRow(context, kind, id)
  if (!row) return { record: id, outcome: "missing" }

  if (kind === "calendar") {
    flushPreferredClasses(context)
    for (const edit of copiesBeforeRemoval(tx, row.id as string))
      // The account sent the deletion. The phone supplies these
      // repairs, so they go back to the account without an edit time.
      save({ ...context, byStudent: true }, edit)
  }

  let tasks: ReturnType<typeof tasksOf> = []
  // A class can have the same id: its tasks stay.
  if (kind === "personalEvent")
    tasks = tasksOf(context, id).filter((task) => {
      const { owner } = fieldsOf(context, "task", task) as RecordFields["task"]
      return "personalEvent" in owner
    })
  const deletion =
    announce(context, { do: "delete", kind, record: id, fields: {} }, [
      { kind, row },
      ...tasks.map((row) => ({ kind: "task" as const, row })),
    ]) ?? WITHOUT_ACCOUNT

  const copy = findUnknown(context, { kind, record: id })
  const copies = [copy]
  const undo: StudentEdit[] = []
  if (kind !== "calendar")
    undo.push(undoDelete(context, kind, id, row, copy, deletion))
  for (const task of tasks) {
    const ofTask = findUnknown(context, { kind: "task", record: task.uuid })
    copies.push(ofTask)
    const taken = { ...deletion, offers: [] }
    undo.push(undoDelete(context, "task", task.uuid, task, ofTask, taken))
  }
  for (const one of copies)
    if (one) tx.delete(syncUnknown).where(isUnknown(one)).run()
  for (const { uuid } of tasks)
    tx.delete(checklistItems).where(eq(checklistItems.uuid, uuid)).run()
  if (kind === "calendar")
    tx.delete(calendarEvents)
      .where(eq(calendarEvents.userCalendarId, row.id as string))
      .run()
  tx.delete(table).where(eq(idColumn, id)).run()
  if (kind === "calendar") {
    context.preferredDirty.current = true
    invalidateCalendarSyncEtag()
  }
  // Another item under this id would be typed by nobody yet.
  typed.delete(`${kind} ${id}`)
  for (const { uuid } of tasks) typed.delete(`task ${uuid}`)

  return { record: id, outcome: "saved", undo }
}

function describeCalendar(
  { tx }: Context,
  {
    calendarId,
    calendar = {},
    name,
    unavailableSince,
    awaitingClasses,
    subscriptionId,
  }: Extract<DeviceWrite, { do: "describeCalendar" }>,
): Outcome {
  const update = withoutUndefined({
    ...serverColumns(calendar),
    name,
    unavailableSince,
    awaitingClasses,
    subscriptionId,
  })
  if (Object.keys(update).length === 0)
    return { record: calendarId, outcome: "unchanged" }
  const { changes } = tx
    .update(userCalendars)
    .set(update)
    .where(eq(userCalendars.id, calendarId))
    .run()
  if (
    changes > 0 &&
    (calendar.token !== undefined || awaitingClasses === true)
  ) {
    invalidateCalendarSyncEtag()
  }
  return { record: calendarId, outcome: changes > 0 ? "saved" : "missing" }
}

const tasksOf = ({ tx }: Queries, eventUid: string) =>
  tx
    .select()
    .from(checklistItems)
    .where(eq(checklistItems.eventUid, eventUid))
    .all()

/** What waits for one item, and this version accepts. */
interface Waiting extends RecordRef {
  kind: RecordKind
  fields: Fields
  canCreate: boolean
}

function acceptedOf(copy: typeof syncUnknown.$inferSelect): Waiting[] {
  const { kind, record } = copy
  if (!isKnown(kind)) return []
  const { known } = splitFields(kind, readJsonObject(copy.fields) ?? {})
  if (Object.keys(known).length === 0) return []
  // The link of a calendar never was in the copy. It comes with a download.
  const canCreate =
    kind !== "calendar" && REQUIRED[kind].every((name) => known[name] != null)
  return [{ kind, record, fields: known, canCreate }]
}

/**
 * Those of a kind, or all. Most copies stay for as long as the version does: what they
 * cost has to be the same for one and for hundreds.
 */
function findWaiting(
  { tx }: Context,
  only?: "calendar" | "task",
): readonly Waiting[] {
  const waiting = tx
    .select()
    .from(syncUnknown)
    .where(only && eq(syncUnknown.kind, only))
    .all()
    .flatMap(acceptedOf)
  // Of an item that never came whole, a part can wait for good.
  const parts = waiting.filter(({ canCreate }) => !canCreate)
  const here = new Set(
    [...new Set(parts.map(({ kind }) => kind))].flatMap((kind) => {
      const { table, id: column } = KIND_TABLES[kind]
      const id = sql<string>`${column}`
      const ids = JSON.stringify(
        parts.flatMap((part) =>
          part.kind === kind ? [cleanId(kind, part.record)] : [],
        ),
      )
      return tx
        .select({ id })
        .from(table)
        .where(sql`${id} in (select value from json_each(${ids}))`)
        .all()
        .map((row) => `${kind} ${row.id}`)
    }),
  )
  return waiting.filter(
    ({ kind, record, canCreate }) =>
      canCreate || here.has(`${kind} ${cleanId(kind, record)}`),
  )
}

/** What waits for the items that a write reads, changes or takes away. */
function waitingFor(context: Context, change: DeviceWrite): readonly Waiting[] {
  if (change.do === "empty") return []
  if (change.do === "placeLearned") return findWaiting(context)
  // Found by the id of the server too: with so few calendars, all of them.
  if (change.do === "describeCalendar" || change.kind === "calendar")
    return findWaiting(context, "calendar")
  const { kind } = change
  const record = presentId(context, kind, change.record)
  const copy = findUnknown(context, { kind, record })
  // Tasks go with their event, and one can wait for this very owner.
  const doTasksGo = kind === "personalEvent" && change.do === "delete"
  return [
    ...(copy ? acceptedOf(copy) : []),
    ...(doTasksGo ? findWaiting(context, "task") : []),
  ]
}

/**
 * It goes to the columns. Nobody typed it: an account receives nothing, and the item
 * keeps its date.
 */
function place(context: Context, waiting: Waiting): void {
  const { kind, record, fields, canCreate } = waiting
  const isHere = findRow(context, kind, cleanId(kind, record)) !== undefined
  if (!isHere && !canCreate) return
  const names = Object.keys(fields)
  takeFromUnknown(context, waiting, names)
  // An account names the events by the ids that they have there, not those of an undo.
  save(
    {
      ...context,
      byStudent: false,
      restored: new Map(),
      typed: new Map(),
      knownAbsent: undefined,
    },
    {
      do: isHere || NATURAL_KINDS.has(kind) ? "change" : "create",
      kind,
      record,
      fields,
      isRepair: true,
    } as Save,
  )
}

function write(context: Context, change: DeviceWrite): Outcome {
  // Then the columns are the whole truth, for the edit, its undo and the account.
  const anyUnknown = hasUnknown(context)
  if (anyUnknown)
    for (const one of waitingFor(context, change)) place(context, one)
  switch (change.do) {
    case "create":
    case "change":
      return save(context, change, !anyUnknown)
    case "delete":
      return remove(context, change)
    case "describeCalendar":
      return describeCalendar(context, change)
    case "placeLearned":
      return { record: "", outcome: "saved" }
    case "empty":
      emptyEveryTable(context.tx)
      context.preferredDirty.current = false
      invalidateCalendarSyncEtag()
      return { record: "", outcome: "saved" }
  }
}

const readPerson = (context: Context): string | null =>
  context.hooks.readPerson?.(context) ?? null

/**
 * The account of one student can start again under another id, and is still theirs. What
 * was done without an account goes to whoever joins (D02, D04).
 */
function isOfAnother({ person }: Undo, context: Context): boolean {
  if (person === null) return false
  const present = readPerson(context)
  return present !== null && present !== person
}

/** An undo is played once, and never in the account of another person. */
function play(context: Context, change: DeviceWrite): Outcome {
  // The one of this call first: the other knows only what is saved.
  const undo = context.played.get(change) ?? undos.get(change)
  if (!undo) return write(context, change)
  const { record, isPlayed } = undo
  if (isOfAnother(undo, context)) return { record, outcome: "unchanged" }
  if (isPlayed) {
    // A task that comes back in this call still follows its event.
    if (change.do === "create")
      context.restored.set(
        `${change.kind} ${idOf(change.kind, change.record)}`,
        record,
      )
    return { record, outcome: "unchanged" }
  }
  const outcome = write(context, change)
  // Not found is not played: the item can still arrive.
  if (outcome.outcome !== "missing")
    context.played.set(change, {
      ...undo,
      record: outcome.record,
      isPlayed: true,
    })
  return outcome
}

/**
 * The two functions that write what a student can edit. Everything of one call is
 * saved, or nothing is. They are synchronous, like the driver: an asynchronous
 * callback would leave the transaction before its writes.
 */
export function createRecordWriter(
  database: ExpoSQLiteDatabase,
  hooks: AccountHooks = {},
) {
  const run = (
    changes: readonly DeviceWrite[],
    byStudent: boolean,
    { tx, check, now = new Date(), knownAbsent }: EditOptions = {},
  ): WriteResult => {
    // The database has the same methods, and would save each write on its own.
    if (tx && typeof tx.rollback !== "function")
      throw new TypeError("tx is not a transaction")
    const played: Context["played"] = new Map()
    const apply = (writer: Transaction): WriteResult => {
      check?.(writer)
      const context: Context = {
        tx: writer,
        statements: createStatements(writer),
        now: now.toISOString(),
        byStudent,
        hooks,
        restored: new Map(),
        typed: new Map(),
        played,
        preferredDirty: { current: false },
        knownAbsent: byStudent ? undefined : knownAbsent,
      }
      const outcomes = changes.map((change) => play(context, change))
      flushPreferredClasses(context)
      // The last write is taken back first.
      const undo = [...outcomes].reverse().flatMap((one) => one.undo ?? [])
      // Nobody takes back what the device wrote.
      if (byStudent)
        for (const edit of undo)
          undos.set(edit, {
            person: readPerson(context),
            record: edit.record,
            isPlayed: false,
          })
      return {
        records: outcomes.map(({ record, outcome }) => ({ record, outcome })),
        undo,
      }
    }
    if (tx) return tx.transaction(apply)
    const result = database.transaction(apply)
    // Only now is it saved: an undo that failed can be played again. In the
    // transaction of a caller nothing says so, and it stays possible to play it.
    for (const [edit, undo] of played) undos.set(edit, undo)
    return result
  }

  return {
    /** What the student did, on any screen. An account receives it. */
    writeStudentEdits: (
      edits: readonly StudentEdit[],
      options?: EditOptions,
    ): WriteResult => run(edits, true, options),

    /**
     * What nobody did by hand: import from the old app, reset, demo data, facts
     * and names sent by the server. An account never receives it.
     */
    writeDeviceData: (
      writes: readonly DeviceWrite[],
      options?: WriteOptions,
    ): WriteResult => run(writes, false, options),

    /** The fields of one record as they are now, `undefined` when it has no row. */
    readRecord<K extends RecordKind>(
      kind: K,
      record: string,
      { tx = database }: { tx?: Writer } = {},
    ): Partial<RecordFields[K]> | undefined {
      const context = { tx, statements: createStatements(tx) }
      const row = findRow(context, kind, idOf(kind, record))
      return row && (fieldsOf(context, kind, row) as Partial<RecordFields[K]>)
    },
  }
}
