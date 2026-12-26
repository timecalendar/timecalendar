import {
  normalizeSubjectKey,
  type SubjectKey,
} from "@timecalendar/client-core/subjects"
import {
  type CalendarOnServer,
  type Fields as AccountFields,
  getSubjectRecordId,
  type LocalRecord,
  type RecordRef,
  type SyncOperation,
} from "@timecalendar/client-core/sync"
import { inArray, notInArray } from "drizzle-orm"

import {
  type Fields,
  KIND_TABLES,
  readFields,
  readJsonObject,
  type RecordKind,
  type Row,
  trimmedId,
} from "./record-kinds"
import {
  calendarEvents,
  personalEvents,
  syncUnknown,
  userCalendars,
} from "./schema"
import type { Writer } from "./write-records"

// The items of this phone as an account names them: the other way round of what
// sync-operations.ts writes.

const EXAM_IN_ACCOUNT: Readonly<Record<string, string>> = {
  forced: "yes",
  dismissed: "no",
}

/** This phone always keeps the milliseconds. An account writes them when needed. */
const shorten = (instant: unknown): unknown =>
  typeof instant === "string" ? instant.replace(/\.000Z$/u, "Z") : instant

export function toAccountFields(fields: Fields): AccountFields {
  const renamed = { ...fields }
  if (typeof fields.exam === "string")
    renamed.exam = EXAM_IN_ACCOUNT[fields.exam] ?? fields.exam
  if (fields.time) {
    const { startsAt, endsAt } = fields.time as Row
    renamed.time = { startsAt: shorten(startsAt), endsAt: shorten(endsAt) }
  }
  return renamed as AccountFields
}

/** An event imported with blanks around its id is known without them. */
const idOfRow = (kind: RecordKind, row: Row): string => {
  const id = String(row[KIND_TABLES[kind].idColumn])
  return kind === "personalEvent" ? id.trim() : id
}

// A subject is found by its key here. An account has a fingerprint in place of a
// very long one, and no subject without a name.
export const toAccountId = (kind: string, id: string): string | null =>
  kind === "subject" ? getSubjectRecordId(id as SubjectKey) : id

const isFingerprint = ({ kind, record }: RecordRef) =>
  kind === "subject" && record.startsWith("sha256:")

/** The id of an item here, when it is not the one of the account. */
function findIdHere(tx: Writer, ref: RecordRef, title?: unknown): string {
  if (!isFingerprint(ref)) return ref.record
  const { table, id } = KIND_TABLES.subject
  const keys = tx.select({ id }).from(table).all() as { id: SubjectKey }[]
  if (typeof title === "string") keys.push({ id: normalizeSubjectKey(title) })
  const isIt = (key: SubjectKey) => getSubjectRecordId(key) === ref.record
  return keys.find((key) => isIt(key.id))?.id ?? ref.record
}

/** An operation of the engine, with the id that this phone gives the item. */
export function toOperationHere(
  tx: Writer,
  operation: SyncOperation,
): SyncOperation {
  if (operation.do === "put" && isFingerprint(operation)) {
    const { rawTitle } = operation.fields
    return { ...operation, record: findIdHere(tx, operation, rawTitle) }
  }
  if (operation.do === "remove" && isFingerprint(operation))
    return { ...operation, record: findIdHere(tx, operation) }
  return operation
}

/** Far below the number of values that SQLite takes in one statement. */
const CHUNK = 500

function* chunksOf<T>(items: readonly T[]): Generator<T[]> {
  for (let start = 0; start < items.length; start += CHUNK)
    yield items.slice(start, start + CHUNK)
}

type Wanted = "all" | readonly RecordRef[]

/** The ids asked for, by kind, as this phone writes them. */
function groupByKind(tx: Writer, refs: readonly RecordRef[]) {
  const ids = new Map<string, Set<string>>()
  for (const ref of refs) {
    const known = ids.get(ref.kind) ?? new Set()
    ids.set(ref.kind, known.add(findIdHere(tx, ref)))
  }
  return ids
}

function readRows(
  tx: Writer,
  kind: RecordKind,
  ids: "all" | ReadonlySet<string>,
): Row[] {
  const { table, id } = KIND_TABLES[kind]
  if (ids === "all") return tx.select().from(table).all()
  return [...chunksOf([...ids])].flatMap((chunk): Row[] =>
    tx
      .select()
      .from(table)
      .where(
        kind === "personalEvent"
          ? inArray(trimmedId(id), chunk)
          : inArray(id, chunk),
      )
      .all(),
  )
}

type Unknown = typeof syncUnknown.$inferSelect

function readUnknown(
  tx: Writer,
  ids: "all" | ReadonlyMap<string, ReadonlySet<string>>,
): Map<string, Unknown> {
  const rows =
    ids === "all"
      ? tx.select().from(syncUnknown).all()
      : [...chunksOf([...ids.values()].flatMap((some) => [...some]))].flatMap(
          (chunk) =>
            tx
              .select()
              .from(syncUnknown)
              .where(inArray(syncUnknown.record, chunk))
              .all()
              // The same id can belong to two kinds.
              .filter(({ kind, record }) => ids.get(kind)?.has(record)),
        )
  return new Map(rows.map((row) => [keyOf(row), row]))
}

const keyOf = ({ kind, record }: RecordRef) => JSON.stringify([kind, record])

/**
 * Null without a token: the account has no calendar, or never gave one. One that this
 * phone marked as missing is given too: the server can have it again.
 */
function readCalendar(row: Row): CalendarOnServer | null {
  const calendar = row as typeof userCalendars.$inferSelect
  if (!calendar.token) return null
  const { id, token, serverName, name, schoolName, schoolId } = calendar
  const { lastUpdatedAt, createdAt } = calendar
  return {
    id,
    token,
    name: serverName ?? name,
    schoolName,
    ...(schoolId !== null && { schoolId }),
    lastUpdatedAt,
    createdAt,
  }
}

/** Reads rows of one moment. Looks for the events once, and only when asked. */
export function createRowReader(tx: Writer) {
  let events: ReadonlySet<string> | undefined
  const hasEvent = (uid: string): boolean => {
    events ??= new Set(
      tx
        .select({ uid: personalEvents.uid })
        .from(personalEvents)
        // On the same id, a page shows the class.
        .where(
          notInArray(
            trimmedId(personalEvents.uid),
            tx.select({ uid: calendarEvents.uid }).from(calendarEvents),
          ),
        )
        .all()
        .map((event) => event.uid.trim()),
    )
    return events.has(uid)
  }
  /** Null for a row that an account cannot name. */
  return (
    kind: RecordKind,
    row: Row,
    unknown?: { fields: string },
  ): LocalRecord | null => {
    const record = toAccountId(kind, idOfRow(kind, row))
    if (record === null) return null
    return {
      kind,
      record,
      fields: {
        ...toAccountFields(readFields(kind, row, hasEvent)),
        ...(readJsonObject(unknown?.fields) as AccountFields | null),
      },
      ...(kind === "calendar" && { calendar: readCalendar(row) }),
    }
  }
}

/** The items asked for, each once, with what this version does not know. */
export function readRecords(tx: Writer, wanted: Wanted): LocalRecord[] {
  const ids = wanted === "all" ? wanted : groupByKind(tx, wanted)
  const unknown = readUnknown(tx, ids)
  const toRecord = createRowReader(tx)
  const records = new Map<string, LocalRecord>()
  for (const kind of Object.keys(KIND_TABLES) as RecordKind[]) {
    const some = ids === "all" ? ids : ids.get(kind)
    if (!some) continue
    for (const row of readRows(tx, kind, some)) {
      const id = idOfRow(kind, row)
      const key = keyOf({ kind, record: id })
      // An older build can leave an event twice. The clean id is the present one,
      // as in write-records.ts.
      if (records.has(key) && row.uid !== id) continue
      const record = toRecord(kind, row, unknown.get(key))
      if (record) records.set(key, record)
    }
  }
  for (const [key, { kind, record, fields, whole }] of unknown)
    if (whole && !records.has(key))
      records.set(key, {
        kind,
        record,
        fields: readJsonObject(fields) as AccountFields,
      })
  return [...records.values()]
}
