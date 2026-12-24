import type {
  Edit,
  QueueEdit,
  QueueRow,
  RecordRef,
  SyncOperation,
} from "@timecalendar/client-core/sync"
import { and, asc, eq, inArray } from "drizzle-orm"

import type { Row } from "./record-kinds"
import { offeredTexts, syncQueue, syncUnknown } from "./schema"
import type { SyncOperationWriter } from "./sync-operations"
import { createRowReader, toAccountFields, toAccountId } from "./sync-records"
import { readMemory, toOffer, toQueueRow } from "./sync-storage"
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

/** Both columns, for the index. `isIn` then tells two kinds with one id apart. */
const isAbout = (
  table: typeof syncQueue | typeof syncUnknown,
  refs: readonly RecordRef[],
) =>
  and(
    inArray(table.kind, [...new Set(refs.map(({ kind }) => kind))]),
    inArray(
      table.record,
      refs.map(({ record }) => record),
    ),
  )

const readQueueOf = (tx: Writer, refs: readonly RecordRef[]): QueueRow[] =>
  tx
    .select()
    .from(syncQueue)
    .where(isAbout(syncQueue, refs))
    .orderBy(asc(syncQueue.sequence))
    .all()
    .filter(isIn(refs))
    .map(toQueueRow)

/** The open offers of the item. For an event, those of its lost tasks too. */
function readOffersOf(tx: Writer, item: RecordRef, refs: readonly RecordRef[]) {
  const isAsked = isIn(refs)
  return tx
    .select()
    .from(offeredTexts)
    .where(eq(offeredTexts.closed, false))
    .all()
    .map(toOffer)
    .filter((offer) => {
      const owner = offer.fields.owner as Row | undefined
      const isItsTask =
        item.kind === "personalEvent" &&
        offer.kind === "task" &&
        owner?.personalEvent === item.record
      return isAsked(offer) || isItsTask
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
  const replaced = rows.filter(
    ({ id, accepted }) => accepted === null && row.replaces.includes(id),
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
      const { tx, now } = context
      const memory = readMemory(tx)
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
      const unknown = tx
        .select()
        .from(syncUnknown)
        .where(isAbout(syncUnknown, refsHere))
        .all()
        .filter(isIn(refsHere))
      const toRecord = createRowReader(tx)
      const records = context.rows.flatMap(({ kind: one, row }, index) => {
        const others = unknown.find((other) => isIn([refsHere[index]!])(other))
        return toRecord(one, row, others) ?? []
      })
      const rows = readQueueOf(tx, refs)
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
          offers: readOffersOf(tx, { kind, record }, refs),
          now,
          newId,
        },
      )
      writeOperations(
        tx,
        isRepair ? operations.map((one) => toRepair(one, rows)) : operations,
        new Date(now),
      )
      if (action === "delete")
        for (const one of unknown)
          tx.delete(syncUnknown)
            .where(isAbout(syncUnknown, [one]))
            .run()
    },

    /**
     * The account may have the deletion already, even when no answer came back: a
     * deletion wins for ever, so what comes back is a new item. After signing out
     * with "keep" no deletion is recorded, and the account still has the item.
     */
    idOfRestored({ kind, record }, tx) {
      const memory = readMemory(tx)
      const isDeletionSent =
        memory?.status === "on" ||
        (memory?.status === "kept" &&
          readQueueOf(tx, [{ kind, record }]).some(
            ({ action }) => action === "delete",
          ))
      return isDeletionSent ? newId() : record
    },
  }
}
