import { and, eq, isNull, ne } from "drizzle-orm"
import type { ExpoSQLiteDatabase } from "drizzle-orm/expo-sqlite"

import {
  type CalendarOnServer,
  canonicalJson,
  type Fields,
  type FieldState,
  type ItemKind,
  KIND_TABLES,
  readDetails,
  readFields,
  readFieldStates,
  readServerColumns,
  type RecordDetails,
  type RecordFields,
  type RecordKind,
  type RequiredFields,
  type Row,
  serverColumns,
  trimmedId,
} from "./record-kinds"
import { emptyEveryTable } from "./reset"
import { calendarEvents, checklistItems, userCalendars } from "./schema"

/** The database, or the transaction a caller already opened. */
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
} & OnServer<K>

type Change<K extends RecordKind> = {
  do: "change"
  kind: K
  record: string
  /** Only what the student changed. `null` clears. */
  fields: Partial<RecordFields[K]>
  details?: RecordDetails[K]
} & Partial<OnServer<K>>

type Delete<K extends ItemKind> = { do: "delete"; kind: K; record: string }

/**
 * One thing the student did: an `Edit` of `client-core`, plus `details`.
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
      do: "describeCalendar"
      calendarId: string
      calendar?: Partial<Omit<CalendarOnServer, "id">>
      /** The name the student sees. Leave it out when an account holds one. */
      name?: string
      unavailableSince?: string | null
      subscriptionId?: string
    }
  /** Empties every table that belongs to one server. */
  | { do: "empty" }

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
  { row, states }: { row?: Row; states: Record<string, FieldState> },
  fields: Fields,
) {
  const { fields: columns, neverCleared } = KIND_TABLES[kind]
  const known = row ? readFields(kind, row) : {}
  const nextStates = { ...states }
  const patch: Row = {}
  const before: Fields = {}
  const isNewItem = !row && !NATURAL_KINDS.has(kind)

  for (const [name, value] of Object.entries(fields)) {
    if (value === undefined) continue
    const column = columns[name]
    if (!column) throw new TypeError(`Unknown field ${kind}.${name}`)
    if (value === null) {
      if (neverCleared.has(name))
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
    // A task that was never ticked goes back to "not done".
    before[name] = known[name] ?? (name === "done" ? false : null)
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
      return {
        uuid: id,
        isChecked: false,
        // `renumber` gives the real order.
        order: Number.MAX_SAFE_INTEGER,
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

/** The columns beside the fields: what the server says, then what we know. */
function besideFields(edit: Save, row: Row | undefined, now: string): Row {
  const { calendar } = edit
  return withoutUndefined({
    ...(calendar && { ...serverColumns(calendar), unavailableSince: null }),
    ...(calendar === null && {
      unavailableSince: row?.unavailableSince ?? now,
    }),
    ...edit.details,
  })
}

/**
 * The server can replace a calendar behind the same subscription. Its classes
 * follow, except when another row already holds the new one: that row goes, and
 * leaves its classes.
 */
function replaceServerCalendar(tx: Writer, from: string, to: string): void {
  const taken = tx
    .delete(userCalendars)
    .where(eq(userCalendars.id, to))
    .run().changes
  const classes = eq(calendarEvents.userCalendarId, from)
  if (taken > 0) tx.delete(calendarEvents).where(classes).run()
  else
    tx.update(calendarEvents).set({ userCalendarId: to }).where(classes).run()
}

const touched = (kind: RecordKind, now: string): Row =>
  kind === "subject" || kind === "task" ? { updatedAt: now } : {}

const withoutUndefined = (row: Row): Row =>
  Object.fromEntries(
    Object.entries(row).filter(([, value]) => value !== undefined),
  )

type Save = Extract<StudentEdit, { do: "change" | "create" }>

function save(context: Context, edit: Save): Outcome {
  const { tx, now, byStudent, reordered } = context
  const { kind } = edit
  const id = idOf(kind, edit.record)
  const { table, id: idColumn, idColumn: idName } = KIND_TABLES[kind]
  const fields: Fields = { ...edit.fields }

  let [row, ...doubles] = findRows(tx, kind, id)
  if (!row && edit.kind === "calendar" && edit.calendar)
    // The same school calendar added again is the subscription already here.
    row = tx
      .select()
      .from(userCalendars)
      .where(eq(userCalendars.id, edit.calendar.id))
      .get()
  const beside = besideFields(edit, row, now)

  if (!row) {
    if (edit.do === "change" && !NATURAL_KINDS.has(kind))
      return { record: id, outcome: "missing" }
    const base = newRow(kind, id, now)
    const states = readFieldStates(base)
    const { changed, patch, before } = diff(context, kind, { states }, fields)
    if (!changed && Object.keys(beside).length === 0)
      return { record: id, outcome: "unchanged" }
    tx.insert(table)
      .values({ ...base, ...patch, ...beside })
      .run()
    if (kind === "personalEvent") rekeyTasks(tx, id)
    if (kind === "task") reordered.add((patch.eventUid as string).trim())
    return {
      record: id,
      outcome: "saved",
      undo: NATURAL_KINDS.has(kind)
        ? undoChange(kind, id, before)
        : [{ do: "delete", kind: kind as ItemKind, record: id }],
    }
  }

  // The student keeps the subscription they had. An account gives its own id.
  const record =
    kind === "calendar" && byStudent ? ((row[idName] as string) ?? id) : id
  const states = readFieldStates(row)
  const { changed, patch, before } = diff(
    context,
    kind,
    { row, states },
    fields,
  )
  for (const double of doubles)
    tx.delete(table).where(eq(idColumn, double[idName])).run()
  if (kind === "personalEvent") rekeyTasks(tx, id)
  if (kind === "calendar" && beside.id !== undefined && beside.id !== row.id)
    replaceServerCalendar(tx, row.id as string, beside.id as string)

  const update = {
    ...(row[idName] === record ? {} : { [idName]: record }),
    ...patch,
    ...(changed ? touched(kind, now) : {}),
    ...beside,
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
  const { neverCleared } = KIND_TABLES[kind]
  const fields = Object.fromEntries(
    Object.entries(before).filter(
      ([name, value]) => value !== null || !neverCleared.has(name),
    ),
  )
  return Object.keys(fields).length > 0
    ? [{ do: "change", kind, record, fields } as StudentEdit]
    : []
}

const undoDelete = (kind: ItemKind, record: string, row: Row): StudentEdit =>
  ({
    do: "create",
    kind,
    record,
    fields: readFields(kind, row),
    ...(kind === "calendar" && { calendar: readServerColumns(row) }),
    details: readDetails(kind, row),
  }) as StudentEdit

function remove(
  { tx }: Context,
  { kind, record }: Extract<StudentEdit, { do: "delete" }>,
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
    calendar = {},
    name,
    unavailableSince,
    subscriptionId,
  }: Extract<DeviceWrite, { do: "describeCalendar" }>,
): Outcome {
  const update = withoutUndefined({
    ...serverColumns(calendar),
    name,
    unavailableSince,
    subscriptionId,
  })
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
  switch (change.do) {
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
