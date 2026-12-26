import type { RecordRef } from "@timecalendar/client-core/sync"
import { and, eq, sql } from "drizzle-orm"

import {
  type Fields,
  KIND_TABLES,
  readJsonObject,
  type RecordKind,
} from "./record-kinds"
import { syncUnknown } from "./schema"
import type { Statements } from "./statements"
import type { Writer } from "./write-records"

// What an account sent and this version has no place for: a copy beside the item. It
// goes away with the item, and an undo brings it back with it (write-records.ts).
//
// A later version can have a column for a name that is there. The copy is then the newer
// of the two: each write on the item gives it its place first, and the start of the app
// does it for all of them.

type Copy = typeof syncUnknown.$inferSelect

/** Required to create the item: without one of them it is kept as unknown. */
export const REQUIRED: Readonly<Record<RecordKind, readonly string[]>> = {
  calendar: ["name", "visible"],
  subject: [],
  classMark: [],
  personalEvent: ["title", "color", "time"],
  task: ["owner", "text"],
  dateMark: ["date", "hidden"],
}

export const isKnown = (kind: string): kind is RecordKind =>
  Object.hasOwn(KIND_TABLES, kind)

const EXAM_HERE: Readonly<Record<string, string>> = {
  yes: "forced",
  no: "dismissed",
}

const toStored = (name: string, value: unknown): unknown =>
  name === "exam" && typeof value === "string"
    ? (EXAM_HERE[value] ?? value)
    : value

/** What this version can write in a column, in the words of this phone, and the rest. */
export function splitFields(kind: RecordKind, fields: Fields) {
  const { fields: columns, neverCleared } = KIND_TABLES[kind]
  const known: Fields = {}
  const others: Fields = {}
  for (const [name, value] of Object.entries(fields)) {
    const column = Object.hasOwn(columns, name) ? columns[name] : undefined
    const stored = toStored(name, value)
    if (
      value === null
        ? column && !neverCleared.has(name)
        : column?.accepts(stored)
    )
      known[name] = stored
    else others[name] = value
  }
  return { known, others }
}

export const isUnknown = ({ kind, record }: RecordRef) =>
  and(eq(syncUnknown.kind, kind), eq(syncUnknown.record, record))

type Queries = { tx: Writer; statements: Statements }

/** Without an account there is none: one read for a call, whatever it writes. */
const presence = ({ tx, statements }: Queries) =>
  statements.reuse("any unknown", () => ({
    isThere: tx.select().from(syncUnknown).limit(1).get() !== undefined,
  }))

export const hasUnknown = (queries: Queries): boolean =>
  presence(queries).isThere

export function keepUnknown(
  queries: Queries,
  { kind, record }: RecordRef,
  fields: Fields,
  whole: boolean,
): Copy {
  const set = { fields: JSON.stringify(fields), whole }
  queries.tx
    .insert(syncUnknown)
    .values({ kind, record, ...set })
    .onConflictDoUpdate({
      target: [syncUnknown.kind, syncUnknown.record],
      set,
    })
    .run()
  // An undo writes one in the middle of a call: the next edits have to find it.
  presence(queries).isThere = true
  return { kind, record, ...set }
}

export function findUnknown(
  queries: Queries,
  { kind, record }: RecordRef,
): Copy | undefined {
  if (!hasUnknown(queries)) return undefined
  const { tx, statements } = queries
  return statements
    .reuse("read unknown", () =>
      tx
        .select()
        .from(syncUnknown)
        .where(
          and(
            eq(syncUnknown.kind, sql.placeholder("kind")),
            eq(syncUnknown.record, sql.placeholder("record")),
          ),
        )
        .prepare(),
    )
    .get({ kind, record })
}

/** Their columns are written in this transaction. A copy with nothing left goes. */
export function takeFromUnknown(
  queries: Queries,
  ref: RecordRef,
  names: readonly string[],
): void {
  const copy = findUnknown(queries, ref)
  const left = readJsonObject(copy?.fields)
  if (!copy || !left || !names.some((name) => Object.hasOwn(left, name))) return
  for (const name of names) delete left[name]
  if (Object.keys(left).length > 0) keepUnknown(queries, copy, left, false)
  else queries.tx.delete(syncUnknown).where(isUnknown(copy)).run()
}
