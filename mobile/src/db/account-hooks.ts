import type {
  Edit,
  QueueEdit,
  QueueRow,
  RecordRef,
  SyncOperation,
} from "@timecalendar/client-core/sync"
import { and, eq, sql } from "drizzle-orm"

import type { Row } from "./record-kinds"
import { offeredTexts, syncQueue, syncState, syncUnknown } from "./schema"
import type { Statements } from "./statements"
import type { SyncOperationWriter } from "./sync-operations"
import { createRowReader, toAccountFields, toAccountId } from "./sync-records"
import { toMemory, toOffer, toQueueRow } from "./sync-storage"
import type { AccountHooks, Writer } from "./write-records"

// What an account adds to an edit of the student, in the transaction that saves it
// (D03). Without an account it reads one row that is not there, and stops.

interface Options {
  /** The one of the engine. */
  queueEdit: QueueEdit
  writeOperations: SyncOperationWriter
  newId: () => string
}

const isIn = (refs: readonly RecordRef[]) => (row: RecordRef) =>
  refs.some(({ kind, record }) => kind === row.kind && record === row.record)

const isAbout = (table: typeof syncQueue | typeof syncUnknown) =>
  and(
    eq(table.kind, sql.placeholder("kind")),
    eq(table.record, sql.placeholder("record")),
  )

/** One call: what it writes in, and what it prepared. */
interface Call {
  tx: Writer
  statements: Statements
}

const readMemory = ({ tx, statements }: Call) =>
  toMemory(
    statements
      .reuse("read memory", () => tx.select().from(syncState).prepare())
      .get(),
  )

const readUnknown = ({ tx, statements }: Call, { kind, record }: RecordRef) =>
  statements
    .reuse("read unknown", () =>
      tx.select().from(syncUnknown).where(isAbout(syncUnknown)).prepare(),
    )
    .get({ kind, record })

const readQueueOf = (
  { tx, statements }: Call,
  refs: readonly RecordRef[],
): QueueRow[] =>
  refs
    .flatMap(({ kind, record }) =>
      statements
        .reuse("read queue", () =>
          tx.select().from(syncQueue).where(isAbout(syncQueue)).prepare(),
        )
        .all({ kind, record }),
    )
    .sort((a, b) => a.sequence - b.sequence)
    .map(toQueueRow)

/** The open offers of the item. For an event, those of its lost tasks too. */
function readOffersOf(
  { tx, statements }: Call,
  item: RecordRef,
  refs: readonly RecordRef[],
) {
  const isAsked = isIn(refs)
  return statements
    .reuse("read open offers", () =>
      tx
        .select()
        .from(offeredTexts)
        .where(eq(offeredTexts.closed, false))
        .prepare(),
    )
    .all()
    .flatMap((row) => {
      const offer = toOffer(row)
      const owner = offer.fields.owner as Row | undefined
      const isItsTask =
        item.kind === "personalEvent" &&
        offer.kind === "task" &&
        owner?.personalEvent === item.record
      return isAsked(offer) || isItsTask ? [offer] : []
    })
}

/**
 * A repair has no time: nobody typed it, so it never wins over an edit. When it
 * replaces an edit that still waits, that one was typed, and gives its time.
 */
function toRepair(
  operation: SyncOperation,
  rows: readonly QueueRow[],
): SyncOperation {
  if (operation.do !== "queue") return operation
  const { row } = operation
  const ids = new Set(row.replaces)
  const replaced = rows.filter(
    ({ id, accepted }) => accepted === null && ids.has(id),
  )
  return { do: "queue", row: { ...row, at: replaced.at(-1)?.at ?? null } }
}

export function createAccountHooks({
  queueEdit,
  writeOperations,
  newId,
}: Options): AccountHooks {
  return {
    beforeEdit({ do: action, kind, calendar, isRepair, ...edit }, context) {
      const { tx, statements, now } = context
      const memory = readMemory(context)
      if (!memory) return
      const record = toAccountId(kind, edit.record)
      // A class without a name has no subject in an account.
      if (record === null) return

      // The tasks of an event that is deleted come after it.
      const tasks = context.rows
        .slice(1)
        .map((task) => ({ kind: task.kind, record: String(task.row.uuid) }))
      const refs = [{ kind, record }, ...tasks]
      const refsHere = [{ kind, record: edit.record }, ...tasks]
      const unknown = refsHere.map((ref) => readUnknown(context, ref))
      const toRecord = createRowReader(tx)
      const records = context.rows.flatMap(({ kind: one, row }, index) => {
        return toRecord(one, row, unknown[index]) ?? []
      })
      const rows = readQueueOf(context, refs)
      const operations = queueEdit(
        {
          do: action,
          kind,
          record,
          ...(action !== "delete" && { fields: toAccountFields(edit.fields) }),
          ...(action === "create" && calendar !== undefined && { calendar }),
        } as Edit,
        {
          memory,
          rows,
          records,
          offers: readOffersOf(context, { kind, record }, refs),
          now,
          newId,
        },
      )
      writeOperations(
        tx,
        isRepair ? operations.map((one) => toRepair(one, rows)) : operations,
        new Date(now),
        statements,
      )
      if (action === "delete")
        for (const one of unknown)
          if (one)
            tx.delete(syncUnknown)
              .where(
                and(
                  eq(syncUnknown.kind, one.kind),
                  eq(syncUnknown.record, one.record),
                ),
              )
              .run()
    },

    /**
     * The account may have the deletion already, even when no answer came back: a
     * deletion wins for ever, so what comes back is a new item. After signing out
     * with "keep" no deletion is recorded, and the account still has the item.
     */
    idOfRestored({ kind, record }, context) {
      const memory = readMemory(context)
      const isDeletionSent =
        memory?.status === "on" ||
        (memory?.status === "kept" &&
          readQueueOf(context, [{ kind, record }]).some(
            ({ action }) => action === "delete",
          ))
      return isDeletionSent ? newId() : record
    },
  }
}
