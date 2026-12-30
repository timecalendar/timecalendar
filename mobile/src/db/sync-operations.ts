import type {
  LocalRecord,
  RecordRef,
  StoredPart,
  SyncOperation,
} from "@timecalendar/client-core/sync"
import {
  and,
  eq,
  getTableColumns,
  getTableName,
  notInArray,
  sql,
} from "drizzle-orm"
import type { ExpoSQLiteDatabase } from "drizzle-orm/expo-sqlite"
import type { AnySQLiteColumn, SQLiteTable } from "drizzle-orm/sqlite-core"

import { invalidateCalendarSyncEtag } from "@/storage"

import { recomputePreferredClasses } from "./class-rows"
import {
  type Fields,
  KIND_TABLES,
  NATURAL_KINDS,
  readJsonObject,
  type RecordKind,
} from "./record-kinds"
import {
  calendarEvents,
  checklistItems,
  classMarks,
  dateMarks,
  offeredTexts,
  personalEvents,
  setAsideRows,
  subjectOverrides,
  syncDownloadRecords,
  syncQueue,
  syncState,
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
} from "./sync-unknown"
import type {
  createRecordWriter,
  DeviceWrite,
  Transaction,
  Writer,
} from "./write-records"

// What the sync engine decided, written on this phone (cloud sync). One list is
// one transaction: joining an account is saved whole, or not at all (D04).

/** What a phone shows and can lose: the classes too, for a calendar that is gone. */
const RECORD_TABLES = [
  userCalendars,
  calendarEvents,
  personalEvents,
  dateMarks,
  checklistItems,
  subjectOverrides,
  classMarks,
  syncUnknown,
] as const

type RecordTable = (typeof RECORD_TABLES)[number]

// A WHERE-less DELETE would not wake the live queries (reset.ts).
const everyRow = sql`1 = 1`

const keyOf = ({ kind, record }: RecordRef) => JSON.stringify([kind, record])

const readIds = (tx: Writer, table: SQLiteTable, id: AnySQLiteColumn) =>
  tx
    .select({ id: sql<string>`${id}` })
    .from(table)
    .all()
    .map((row) => row.id)

const toText = (value: unknown): string => JSON.stringify(value)

// --- The state, one row -------------------------------------------------------

function setState(
  tx: Writer,
  set: Partial<Omit<typeof syncState.$inferInsert, "id">>,
): void {
  tx.insert(syncState)
    .values({ id: 1, ...set })
    .onConflictDoUpdate({ target: syncState.id, set })
    .run()
  // Nothing left to remember: as on a phone that never had an account.
  tx.delete(syncState)
    .where(
      sql`${syncState.memory} is null and ${syncState.download} is null and ${syncState.setAsideAt} is null`,
    )
    .run()
}

// --- The copy set aside -------------------------------------------------------

const columnsOf = (table: RecordTable) =>
  Object.values(getTableColumns(table)).map(({ name }) => name)

/** In SQL, row by row inside SQLite: thousands of classes in one statement. */
function setAside(tx: Transaction, savedAt: string): void {
  // The same list applied again must not copy the data of the account over that
  // of the student.
  const present = tx.select().from(syncState).get()?.setAsideAt
  if (present === savedAt) return
  tx.delete(setAsideRows).where(everyRow).run()
  for (const table of RECORD_TABLES) {
    const content = sql.join(
      columnsOf(table).map(
        (name) => sql`${sql.raw(`'${name}'`)}, ${sql.identifier(name)}`,
      ),
      sql`, `,
    )
    tx.run(sql`
      insert into ${setAsideRows} (table_name, row_key, content)
      select ${getTableName(table)}, cast(rowid as text), json_object(${content})
      from ${table}`)
  }
  setState(tx, { setAsideAt: savedAt })
}

function putBack(tx: Transaction): void {
  if (!tx.select().from(syncState).get()?.setAsideAt)
    throw new Error("There is no copy to put back")
  erase(tx, ["records"])
  tx.delete(calendarEvents).where(everyRow).run()
  for (const table of RECORD_TABLES) {
    const names = columnsOf(table)
    const columns = names.map((name) => sql.identifier(name))
    // A column added since the copy reads as null, like in any older row.
    // `is_preferred` is NOT NULL and recomputed right after restoring all tables.
    const values = names.map((name) =>
      table === calendarEvents && name === "is_preferred"
        ? sql`coalesce(json_extract(content, '$.is_preferred'), 1)`
        : sql`json_extract(content, ${sql.raw(`'$.${name}'`)})`,
    )
    tx.run(sql`
      insert into ${table} (${sql.join(columns, sql`, `)})
      select ${sql.join(values, sql`, `)} from ${setAsideRows}
      where table_name = ${getTableName(table)}
      order by cast(row_key as integer)`)
  }
  recomputePreferredClasses(tx)
  erase(tx, ["queue", "memory", "download", "offers", "setAside"])
  invalidateCalendarSyncEtag()
}

// The privacy policy says this period: `retention.test.ts` of the website reads
// this line.
const SET_ASIDE_DAYS = 30
const COPY_LASTS_MS = SET_ASIDE_DAYS * 24 * 60 * 60 * 1000
/** No phone had a copy before: an earlier clock is a clock that lost its date. */
const FIRST_COPY = Date.parse("2026-12-01T00:00:00Z")

/**
 * When the app starts, and before anything reads the copy. The moment is in the
 * database, so a phone restored from a backup follows the same rule.
 */
export function eraseExpiredCopy(
  database: ExpoSQLiteDatabase,
  now: Date,
): void {
  const savedAt = database.select().from(syncState).get()?.setAsideAt
  if (!savedAt || now.getTime() < FIRST_COPY) return
  const age = now.getTime() - Date.parse(savedAt)
  // Saved while the clock was ahead: the 30 days begin now, or never end.
  if (age < 0)
    database.transaction((tx) =>
      setState(tx, { setAsideAt: now.toISOString() }),
    )
  else if (!(age < COPY_LASTS_MS))
    database.transaction((tx) => erase(tx, ["setAside"]))
}

// --- Erasing ------------------------------------------------------------------

/** The classes stay until the end of the list: a calendar can come back in it. */
function erase(tx: Writer, parts: readonly StoredPart[]): void {
  for (const part of parts)
    switch (part) {
      case "records":
        for (const table of RECORD_TABLES)
          if (table !== calendarEvents) tx.delete(table).where(everyRow).run()
        invalidateCalendarSyncEtag()
        break
      case "queue":
        tx.delete(syncQueue).where(everyRow).run()
        break
      case "offers":
        tx.delete(offeredTexts).where(everyRow).run()
        break
      case "memory":
        setState(tx, { memory: null })
        break
      case "download":
        tx.delete(syncDownloadRecords).where(everyRow).run()
        setState(tx, { download: null })
        break
      case "setAside":
        tx.delete(setAsideRows).where(everyRow).run()
        setState(tx, { setAsideAt: null })
        break
      default:
        throw new Error(`Unknown part ${part satisfies never}`)
    }
}

const eraseClassesWithoutCalendar = (tx: Transaction) => {
  tx.delete(calendarEvents)
    .where(
      notInArray(
        calendarEvents.userCalendarId,
        tx.select({ id: userCalendars.id }).from(userCalendars),
      ),
    )
    .run()
  recomputePreferredClasses(tx)
}

// --- The operations -----------------------------------------------------------

export type SyncOperationWriter = (
  tx: Transaction,
  operations: readonly SyncOperation[],
  now: Date,
  /** Those of the call that this is a part of. */
  statements?: Statements,
) => void

/** Both work inside a transaction that the caller opened. */
export function createSyncOperationWriter({
  writeDeviceData,
}: Pick<ReturnType<typeof createRecordWriter>, "writeDeviceData">): {
  /** Writes operations in order. */
  writeOperations: SyncOperationWriter
  /** Gives the fields that a column refused, as "kind.field". */
  placeLearned: (tx: Transaction, now: Date) => string[]
} {
  /**
   * Items that follow each other, in one call: thousands of items do not each read what
   * is already here.
   */
  function putAll(
    tx: Transaction,
    items: readonly LocalRecord[],
    now: Date,
    statements: Statements,
  ): void {
    const unknowns = new Map(
      tx
        .select()
        .from(syncUnknown)
        .all()
        .map((row) => [keyOf(row), row]),
    )
    const keep = (item: LocalRecord, fields: Fields, whole: boolean) => {
      const { kind, record } = item
      unknowns.set(
        keyOf(item),
        keepUnknown({ tx, statements }, { kind, record }, fields, whole),
      )
    }
    const idsHere = new Map<RecordKind, Set<string>>()
    const seenCleanIds = new Map<RecordKind, Set<string>>()
    let calendarServerIds: Set<string> | undefined
    const listIds = (kind: RecordKind) => {
      const existing = idsHere.get(kind)
      if (existing !== undefined) return existing
      if (kind === "calendar") {
        const rows = tx
          .select({
            subscriptionId: userCalendars.subscriptionId,
            id: userCalendars.id,
          })
          .from(userCalendars)
          .all()
        const ids = new Set<string>()
        calendarServerIds = new Set<string>()
        for (const row of rows) {
          ids.add(row.subscriptionId)
          calendarServerIds.add(row.id)
        }
        idsHere.set(kind, ids)
        return ids
      }
      const { table, id } = KIND_TABLES[kind]
      const ids = new Set(readIds(tx, table, id))
      idsHere.set(kind, ids)
      return ids
    }
    const listCleanIds = (kind: RecordKind) => {
      let seen = seenCleanIds.get(kind)
      if (seen === undefined) {
        seen = new Set<string>()
        seenCleanIds.set(kind, seen)
      }
      return seen
    }

    const writes: DeviceWrite[] = []
    const knownAbsent = new Set<DeviceWrite>()
    for (const item of items) {
      const { kind, record, calendar } = item
      const unknown = unknowns.size > 0 ? unknowns.get(keyOf(item)) : undefined
      const kept = unknown ? (readJsonObject(unknown.fields) ?? {}) : undefined
      if (!isKnown(kind)) {
        keep(item, { ...kept, ...item.fields }, true)
        continue
      }
      const isWhole = unknown?.whole === true
      // An item kept whole can become complete with what comes now.
      const fields: Fields = isWhole ? { ...kept, ...item.fields } : item.fields
      const { known, others: received } = splitFields(kind, fields)
      const ids = listIds(kind)
      const isHere = ids.has(record)
      if (!isHere && REQUIRED[kind].some((name) => known[name] == null)) {
        keep(item, fields, true)
        continue
      }
      ids.add(record)

      const cleanRecord = kind === "task" ? record : record.trim()
      const seenClean = listCleanIds(kind)
      let isNewRow =
        !isHere && cleanRecord === record && !seenClean.has(cleanRecord)
      seenClean.add(cleanRecord)
      if (kind === "calendar") {
        const serverId = calendar?.id ?? cleanRecord
        if (calendarServerIds?.has(serverId)) isNewRow = false
        calendarServerIds?.add(serverId)
      }

      const write = {
        do: isHere || NATURAL_KINDS.has(kind) ? "change" : "create",
        kind,
        record,
        fields: known,
        ...(calendar !== undefined && { calendar }),
      } as DeviceWrite
      writes.push(write)
      if (isNewRow) knownAbsent.add(write)

      let hasReceivedOthers = false
      for (const name in received) {
        if (Object.hasOwn(received, name)) {
          hasReceivedOthers = true
          break
        }
      }
      if (unknown !== undefined || hasReceivedOthers) {
        const others: Fields = { ...kept, ...received }
        // What comes is newer than what waits.
        for (const name of Object.keys(known)) delete others[name]
        if (Object.keys(others).length > 0) keep(item, others, false)
        else if (unknown) {
          tx.delete(syncUnknown).where(isUnknown(item)).run()
          unknowns.delete(keyOf(item))
        }
      }
    }
    if (writes.length === 0) return
    const { records } = writeDeviceData(writes, {
      tx,
      now,
      ...(knownAbsent.size > 0 && { knownAbsent }),
    })
    // Nothing is lost without a word: the whole list is undone.
    if (records.some(({ outcome }) => outcome === "missing"))
      throw new Error("An item of the account could not be written")
  }

  /**
   * The app was updated, and knows a field or a kind that an account had already sent.
   * An error of the database is not a refusal: it goes out, and undoes everything.
   */
  function placeLearned(tx: Transaction, now: Date): string[] {
    writeDeviceData([{ do: "placeLearned" }], { tx, now })
    const refused = tx
      .select()
      .from(syncUnknown)
      .all()
      .flatMap(({ kind, fields }) => {
        if (!isKnown(kind)) return []
        const { others } = splitFields(kind, readJsonObject(fields) ?? {})
        return Object.keys(others).flatMap((name) =>
          Object.hasOwn(KIND_TABLES[kind].fields, name)
            ? [`${kind}.${name}`]
            : [],
        )
      })
    return [...new Set(refused)]
  }

  function remove(
    tx: Transaction,
    ref: RecordRef,
    now: Date,
    statements: Statements,
  ): void {
    const { kind, record } = ref
    if (kind === "calendar" || kind === "task")
      // A calendar goes with its classes.
      writeDeviceData([{ do: "delete", kind, record }], { tx, now })
    else if (isKnown(kind)) {
      // The event alone. The engine names each task that goes with it: the others
      // are on their way to the event that this one became.
      const { table, id } = KIND_TABLES[kind]
      tx.delete(table).where(eq(id, record)).run()
    }
    if (hasUnknown({ tx, statements }))
      tx.delete(syncUnknown).where(isUnknown(ref)).run()
  }

  function moveCalendar(
    tx: Transaction,
    from: string,
    to: string,
    now: Date,
  ): void {
    const find = (subscription: string) =>
      tx
        .select()
        .from(userCalendars)
        .where(eq(userCalendars.subscriptionId, subscription))
        .get()
    const [old, kept] = [find(from), find(to)]
    if (!old) return
    const queries = { tx, statements: createStatements(tx) }
    const oldRef = { kind: "calendar", record: from }
    const newRef = { kind: "calendar", record: to }
    if (!kept) {
      const calendar = { calendarId: old.id, subscriptionId: to }
      writeDeviceData([{ do: "describeCalendar", ...calendar }], { tx, now })
      const unknown = findUnknown(queries, oldRef)
      if (unknown && !findUnknown(queries, newRef))
        tx.update(syncUnknown)
          .set({ record: to })
          .where(isUnknown(oldRef))
          .run()
    } else {
      moveClasses(tx, old.id, kept.id)
      const calendar = { kind: "calendar" as const, record: from }
      writeDeviceData([{ do: "delete", ...calendar }], { tx, now })
    }
    tx.delete(syncUnknown).where(isUnknown(oldRef)).run()
  }

  /** Two imports of one timetable: a class that both have is not shown twice. */
  function moveClasses(tx: Transaction, from: string, to: string): void {
    tx.run(sql`
      delete from calendar_events where user_calendar_id = ${from} and exists (
        select 1 from calendar_events as kept
        where kept.user_calendar_id = ${to}
          and (kept.uid = calendar_events.uid or (kept.all_day = calendar_events.all_day
          and kept.starts_at = calendar_events.starts_at
          and kept.ends_at = calendar_events.ends_at
          and kept.title = calendar_events.title
          and kept.location is calendar_events.location)))`)
    tx.update(calendarEvents)
      .set({ userCalendarId: to })
      .where(eq(calendarEvents.userCalendarId, from))
      .run()
    recomputePreferredClasses(tx)
    invalidateCalendarSyncEtag()
  }

  function writeOne(
    tx: Transaction,
    operation: Exclude<SyncOperation, { do: "put" }>,
    now: Date,
    statements: Statements,
  ): void {
    switch (operation.do) {
      case "remove":
        return remove(tx, operation, now, statements)
      case "moveCalendar":
        return moveCalendar(tx, operation.from, operation.to, now)
      case "queue": {
        const { id, fields, replaces, refused, ...row } = operation.row
        const values: typeof syncQueue.$inferInsert = {
          ...row,
          changeId: id,
          fields: toText(fields),
          replaces: toText(replaces),
          refused: toText(refused),
        }
        statements.insert(syncQueue, values, {
          name: "changeId",
          column: syncQueue.changeId,
        })
        return
      }
      case "unqueue":
        for (const id of operation.ids)
          statements
            .reuse("unqueue", () =>
              tx
                .delete(syncQueue)
                .where(eq(syncQueue.changeId, sql.placeholder("id")))
                .prepare(),
            )
            .run({ id })
        return
      case "remember":
        return setState(tx, { memory: toText(operation.memory) })
      case "hold": {
        setState(tx, { download: toText(operation.download) })
        if (operation.records.length === 0) return
        const holdRecord = statements.reuse("hold", () =>
          tx
            .insert(syncDownloadRecords)
            .values({
              kind: sql.placeholder("kind"),
              record: sql.placeholder("record"),
              content: sql.placeholder("content"),
            })
            .onConflictDoUpdate({
              target: [syncDownloadRecords.kind, syncDownloadRecords.record],
              set: { content: sql`excluded.content` },
            })
            .prepare(),
        )
        for (const item of operation.records) {
          const { kind, record } = item
          holdRecord.run({ kind, record, content: toText(item) })
        }
        return
      }
      case "offer": {
        const { kind, record, fields, tasks, ...rest } = operation.offer
        const set = { ...rest, fields: toText(fields), tasks: toText(tasks) }
        tx.insert(offeredTexts)
          .values({ kind, record, ...set })
          .onConflictDoUpdate({
            target: [offeredTexts.kind, offeredTexts.record],
            set,
          })
          .run()
        return
      }
      case "dropOffer": {
        const { kind, record } = operation.offer
        tx.delete(offeredTexts)
          .where(
            and(eq(offeredTexts.kind, kind), eq(offeredTexts.record, record)),
          )
          .run()
        return
      }
      case "setAside":
        return setAside(tx, operation.savedAt)
      case "putBack":
        putBack(tx)
        // It can be older than the present version.
        placeLearned(tx, now)
        return
      case "erase":
        return erase(tx, operation.parts)
      default:
        throw new Error(
          `Unknown operation ${toText(operation satisfies never)}`,
        )
    }
  }

  const writeOperations: SyncOperationWriter = (
    tx,
    operations,
    now,
    statements = createStatements(tx),
  ) => {
    let puts: LocalRecord[] = []
    const flush = () => {
      if (puts.length > 0) putAll(tx, puts, now, statements)
      puts = []
    }
    let isErased = false
    for (const operation of operations)
      if (operation.do === "put") puts.push(operation)
      else {
        flush()
        writeOne(tx, operation, now, statements)
        if (operation.do === "erase" && operation.parts.includes("records"))
          isErased = true
      }
    flush()
    // Fetching the classes of a calendar that stays would need the network.
    if (isErased) eraseClassesWithoutCalendar(tx)
  }
  return { writeOperations, placeLearned }
}
