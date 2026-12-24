import { and, eq, isNull, ne } from "drizzle-orm"
import type { ExpoSQLiteDatabase } from "drizzle-orm/expo-sqlite"

import {
  canonicalJson,
  type Fields,
  type FieldState,
  type ItemKind,
  KIND_TABLES,
  readDetails,
  readFields,
  readFieldStates,
  type RecordDetails,
  type RecordFields,
  type RecordKind,
  type Row,
  trimmedId,
} from "./record-kinds"
import { emptyEveryTable } from "./reset"
import { calendarEvents, checklistItems, userCalendars } from "./schema"

/** The database, or the transaction a caller already opened. */
export type Writer = Pick<
  ExpoSQLiteDatabase,
  "delete" | "insert" | "select" | "update"
>

/**
 * A new item. Leave out a field that nobody filled: `null` says it was emptied.
 */
export type NewFields<K extends RecordKind> = {
  [
    F in keyof RecordFields[K] as null extends RecordFields[K][F] ? never : F
  ]: RecordFields[K][F]
} & Partial<RecordFields[K]>

type Create<K extends ItemKind> = {
  action: "create"
  kind: K
  /** Its id, from `newId()`, or computed when an offered text is restored. */
  record: string
  fields: NewFields<K>
} & (K extends "calendar"
  ? { details: RecordDetails[K] }
  : { details?: RecordDetails[K] })

type Change<K extends RecordKind> = {
  action: "change"
  kind: K
  record: string
  /** Only what the student changed. `null` clears. */
  fields: Partial<RecordFields[K]>
  details?: Partial<RecordDetails[K]>
}

type Delete<K extends ItemKind> = { action: "delete"; kind: K; record: string }

/**
 * One thing the student did.
 *
 * - "create" of an id that is already there changes that item: a gesture made
 *   twice writes one item.
 * - "change" writes a subject or a class mark that has no row yet. It never
 *   brings back an item that was deleted: the result says "missing".
 * - "delete" of a personal event deletes its tasks, and that of a calendar
 *   removes its classes.
 */
export type StudentEdit =
  | { [K in ItemKind]: Create<K> | Delete<K> }[ItemKind]
  | { [K in RecordKind]: Change<K> }[RecordKind]

/** A write nobody made by hand, in the same shapes, and two of its own. */
export type DeviceWrite =
  | StudentEdit
  | {
      /** What the server says about a calendar, found by the server's id. */
      action: "describeCalendar"
      calendarId: string
      details: Partial<Omit<RecordDetails["calendar"], "id">> & {
        subscriptionId?: string
        sharedName?: string
      }
    }
  /** Empties every table that belongs to one server. */
  | { action: "empty" }

export interface WriteResult {
  /** One per write, in order. */
  records: {
    /** The id really used. It can differ from the one asked for a "create". */
    record: string
    outcome: "saved" | "unchanged" | "missing"
  }[]
  /** The edits that take this one back, and nothing else. */
  undo: StudentEdit[]
}

export interface WriteOptions {
  /** Joins a transaction that is already open. */
  tx?: Writer
  now?: Date
}

type Outcome = WriteResult["records"][number] & { undo?: StudentEdit[] }

interface Context {
  tx: Writer
  now: string
  byStudent: boolean
  /** Owners whose tasks may have changed order. */
  reordered: Set<string>
}

const NATURAL_KINDS: ReadonlySet<RecordKind> = new Set(["subject", "classMark"])

const idOf = (kind: RecordKind, record: string): string => {
  // A title key can be "": a class without a name.
  const id = kind === "task" ? record : record.trim()
  if (id === "" && kind !== "subject")
    throw new TypeError(`Empty id for a ${kind}`)
  return id
}

function findRows(tx: Writer, kind: RecordKind, id: string): Row[] {
  const { table, id: column } = KIND_TABLES[kind]
  const rows: Row[] = tx
    .select()
    .from(table)
    .where(
      kind === "personalEvent" ? eq(trimmedId(column), id) : eq(column, id),
    )
    .all()
  // The exact id first: a padded double is what an older version left.
  return rows.sort((a, b) => Number(b.uid === id) - Number(a.uid === id))
}

/** The columns to write for the fields that really change, and their old values. */
function diff(
  { byStudent }: Context,
  kind: RecordKind,
  row: Row | undefined,
  fields: Fields,
) {
  const { fields: columns, required } = KIND_TABLES[kind]
  const known = row ? readFields(kind, row) : {}
  const states = row ? readFieldStates(row) : {}
  const nextStates: Record<string, FieldState> = { ...states }
  const patch: Row = {}
  const before: Fields = {}
  const isNewItem = !row && !NATURAL_KINDS.has(kind)

  for (const [name, value] of Object.entries(fields)) {
    if (value === undefined) continue
    const column = columns[name]
    if (!column) throw new TypeError(`Unknown field ${kind}.${name}`)
    if (value === null) {
      if (required.has(name))
        throw new TypeError(`${kind}.${name} cannot be cleared`)
      // An empty form field that was never filled is not an edit. A new item is
      // given its nulls: an undo brings back what the student had emptied.
      if (known[name] === null || (byStudent && !isNewItem && !(name in known)))
        continue
    } else if (canonicalJson(value) === canonicalJson(known[name])) continue
    if (name === "class" && known.class !== undefined) continue

    Object.assign(patch, column.write(value))
    if (value === null) nextStates[name] = "cleared"
    else delete nextStates[name]
    before[name] = known[name] ?? null
  }

  const changed = Object.keys(before).length > 0
  if (changed && canonicalJson(states) !== canonicalJson(nextStates))
    patch.fieldStates =
      Object.keys(nextStates).length > 0 ? canonicalJson(nextStates) : null
  return { changed, patch, before }
}

/** Columns a new row needs beside the fields the caller gave. */
function newRow(kind: RecordKind, id: string, now: string): Row {
  switch (kind) {
    case "personalEvent":
      return { uid: id, exportedAt: now }
    case "task":
      // `renumber` gives the real order.
      return {
        uuid: id,
        order: Number.MAX_SAFE_INTEGER,
        createdAt: now,
        updatedAt: now,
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
    case "calendar":
      return { subscriptionId: id }
  }
}

const touched = (kind: RecordKind, now: string): Row =>
  kind === "subject" || kind === "task" ? { updatedAt: now } : {}

const withoutUndefined = (row: Row): Row =>
  Object.fromEntries(
    Object.entries(row).filter(([, value]) => value !== undefined),
  )

type Save = Extract<StudentEdit, { action: "change" | "create" }>

function save(context: Context, edit: Save): Outcome {
  const { tx, now, reordered } = context
  const { action, kind } = edit
  const id = idOf(kind, edit.record)
  const { table, id: idColumn, idColumn: idName } = KIND_TABLES[kind]
  const details = withoutUndefined({ ...edit.details })

  let [row, ...doubles] = findRows(tx, kind, id)
  if (!row && kind === "calendar" && action === "create") {
    // The same school calendar added again is the subscription already here.
    row = tx
      .select()
      .from(userCalendars)
      .where(eq(userCalendars.id, details.id as string))
      .get()
  }

  if (!row) {
    if (action === "change" && !NATURAL_KINDS.has(kind))
      return { record: id, outcome: "missing" }
    const base = newRow(kind, id, now)
    const { changed, patch, before } = diff(context, kind, undefined, {
      ...edit.fields,
    })
    if (!changed && Object.keys(details).length === 0)
      return { record: id, outcome: "unchanged" }
    if ("rawTitle" in patch) delete base.fieldStates
    else if (patch.fieldStates && base.fieldStates)
      patch.fieldStates = canonicalJson({
        ...readFieldStates(base),
        ...readFieldStates(patch),
      })
    tx.insert(table)
      .values({ ...base, ...patch, ...details })
      .run()
    if (kind === "personalEvent") rekeyTasks(tx, id)
    if (kind === "task") reordered.add((patch.eventUid as string).trim())
    return {
      record: id,
      outcome: "saved",
      undo: NATURAL_KINDS.has(kind)
        ? undoChange(kind, id, before)
        : [{ action: "delete", kind: kind as ItemKind, record: id }],
    }
  }

  const record = kind === "calendar" ? ((row[idName] as string) ?? id) : id
  const { changed, patch, before } = diff(context, kind, row, {
    ...edit.fields,
  })
  const rekeyed = row[idName] === record ? {} : { [idName]: record }
  for (const double of doubles)
    tx.delete(table).where(eq(idColumn, double[idName])).run()
  if (kind === "personalEvent") rekeyTasks(tx, id)

  const update = {
    ...rekeyed,
    ...patch,
    ...(changed ? touched(kind, now) : {}),
    ...details,
  }
  if (Object.keys(update).length > 0)
    tx.update(table)
      .set(update)
      .where(
        kind === "calendar"
          ? eq(userCalendars.id, row.id as string)
          : eq(idColumn, row[idName]),
      )
      .run()
  if (kind === "task" && ("position" in patch || "eventUid" in patch))
    reordered.add(((patch.eventUid ?? row.eventUid) as string).trim())
  return {
    record,
    outcome: changed ? "saved" : "unchanged",
    undo: changed ? undoChange(kind, record, before) : [],
  }
}

function undoChange(
  kind: RecordKind,
  record: string,
  before: Fields,
): StudentEdit[] {
  const { required } = KIND_TABLES[kind]
  const fields = Object.fromEntries(
    Object.entries(before).filter(
      ([name, value]) => value !== null || !required.has(name),
    ),
  )
  return Object.keys(fields).length > 0
    ? [{ action: "change", kind, record, fields } as StudentEdit]
    : []
}

const undoDelete = (kind: ItemKind, record: string, row: Row): StudentEdit =>
  ({
    action: "create",
    kind,
    record,
    fields: readFields(kind, row),
    details: readDetails(kind, row),
  }) as StudentEdit

function remove(
  { tx }: Context,
  { kind, record }: Extract<StudentEdit, { action: "delete" }>,
): Outcome {
  const id = idOf(kind, record)
  const { table, id: idColumn, idColumn: idName } = KIND_TABLES[kind]
  const rows = findRows(tx, kind, id)
  const undo = rows.slice(0, 1).map((row) => undoDelete(kind, id, row))

  if (kind === "personalEvent") {
    // A class can have the same id: its tasks carry a copy of it, and stay.
    const owned = and(
      eq(trimmedId(checklistItems.eventUid), id),
      isNull(checklistItems.ownerClass),
    )
    for (const task of tx.select().from(checklistItems).where(owned).all())
      undo.push(undoDelete("task", task.uuid, task))
    tx.delete(checklistItems).where(owned).run()
  }
  if (kind === "calendar")
    for (const row of rows)
      tx.delete(calendarEvents)
        .where(eq(calendarEvents.userCalendarId, row.id as string))
        .run()
  for (const row of rows)
    tx.delete(table).where(eq(idColumn, row[idName])).run()

  return {
    record: id,
    outcome: undo.length > 0 ? "saved" : "missing",
    // Tasks without their event would have no owner to go back to.
    undo: rows.length > 0 ? undo : [],
  }
}

function describeCalendar(
  { tx }: Context,
  {
    calendarId,
    details: { sharedName, ...details },
  }: Extract<DeviceWrite, { action: "describeCalendar" }>,
): Outcome {
  const update = withoutUndefined({ ...details, name: sharedName })
  if (Object.keys(update).length === 0)
    return { record: calendarId, outcome: "unchanged" }
  const { changes } = tx
    .update(userCalendars)
    .set(update)
    .where(eq(userCalendars.id, calendarId))
    .run()
  return { record: calendarId, outcome: changes > 0 ? "saved" : "missing" }
}

/** Tasks of an event imported with a padded id follow it to the clean one. */
function rekeyTasks(tx: Writer, id: string): void {
  tx.update(checklistItems)
    .set({ eventUid: id })
    .where(
      and(
        eq(trimmedId(checklistItems.eventUid), id),
        ne(checklistItems.eventUid, id),
      ),
    )
    .run()
}

/**
 * Keeps the integer `order`, which today's lists and an older build sort on, in
 * line with `position`. A task without a position comes last: an older build
 * added it.
 */
function renumber(tx: Writer, eventUid: string): void {
  const tasks = tx
    .select({
      uuid: checklistItems.uuid,
      position: checklistItems.position,
      order: checklistItems.order,
    })
    .from(checklistItems)
    .where(eq(trimmedId(checklistItems.eventUid), eventUid))
    .all()
    .sort((a, b) => {
      if (a.position === null || b.position === null)
        return (
          Number(a.position === null) - Number(b.position === null) ||
          a.order - b.order ||
          compare(a.uuid, b.uuid)
        )
      return compare(a.position, b.position) || compare(a.uuid, b.uuid)
    })
  for (const [index, task] of tasks.entries())
    if (task.order !== index + 1)
      tx.update(checklistItems)
        .set({ order: index + 1 })
        .where(eq(checklistItems.uuid, task.uuid))
        .run()
}

const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0)

function write(context: Context, change: DeviceWrite): Outcome {
  switch (change.action) {
    case "create":
    case "change":
      return save(context, change)
    case "delete":
      return remove(context, change)
    case "describeCalendar":
      return describeCalendar(context, change)
    case "empty":
      emptyEveryTable(context.tx)
      return { record: "", outcome: "saved" }
  }
}

/**
 * The two functions that write what a student can edit. Everything of one call is
 * saved, or nothing is. They are synchronous, like the driver: an asynchronous
 * callback would leave the transaction before its writes.
 */
export function createRecordWriter(database: ExpoSQLiteDatabase) {
  const run = (
    changes: readonly DeviceWrite[],
    byStudent: boolean,
    { tx, now = new Date() }: WriteOptions = {},
  ): WriteResult => {
    const apply = (writer: Writer): WriteResult => {
      const context: Context = {
        tx: writer,
        now: now.toISOString(),
        byStudent,
        reordered: new Set(),
      }
      const outcomes = changes.map((change) => write(context, change))
      for (const owner of context.reordered) renumber(writer, owner)
      return {
        records: outcomes.map(({ record, outcome }) => ({ record, outcome })),
        // The last write is taken back first.
        undo: [...outcomes].reverse().flatMap(({ undo }) => undo ?? []),
      }
    }
    return tx ? apply(tx) : database.transaction(apply)
  }

  return {
    /** What the student did, on any screen. An account receives it. */
    writeStudentEdits: (
      edits: readonly StudentEdit[],
      options?: WriteOptions,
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
      { tx = database }: Pick<WriteOptions, "tx"> = {},
    ): Partial<RecordFields[K]> | undefined {
      const [row] = findRows(tx, kind, idOf(kind, record))
      return row && (readFields(kind, row) as Partial<RecordFields[K]>)
    },
  }
}
