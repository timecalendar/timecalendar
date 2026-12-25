import type {
  Edit,
  OfferedText,
  QueueEdit,
  QueueRow,
  RecordRef,
  SyncMemory,
  SyncOperation,
} from "@timecalendar/client-core/sync"
import { and, eq, sql } from "drizzle-orm"

import type { Row } from "./record-kinds"
import { offeredTexts, syncQueue, syncState } from "./schema"
import type { Statements } from "./statements"
import type { SyncOperationWriter } from "./sync-operations"
import { createRowReader, toAccountFields, toAccountId } from "./sync-records"
import { toMemory, toOffer, toQueueRow } from "./sync-storage"
import { findUnknown } from "./sync-unknown"
import type { AccountHooks, Deletion, Writer } from "./write-records"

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

const readQueueOf = (
  { tx, statements }: Call,
  refs: readonly RecordRef[],
): QueueRow[] =>
  refs
    .flatMap(({ kind, record }) =>
      statements
        .reuse("read queue", () =>
          tx
            .select()
            .from(syncQueue)
            .where(
              and(
                eq(syncQueue.kind, sql.placeholder("kind")),
                eq(syncQueue.record, sql.placeholder("record")),
              ),
            )
            .prepare(),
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

/** Without a row for the deletion, its undo can turn each operation around. */
function toDeletion(
  memory: SyncMemory,
  operations: readonly SyncOperation[],
  rows: readonly QueueRow[],
  offers: readonly OfferedText[],
): Deletion {
  if (operations.some((one) => one.do === "queue"))
    return { memory, isRecorded: true, putBack: [] }
  const putBack = [...operations]
    .reverse()
    .flatMap((one): readonly SyncOperation[] => {
      switch (one.do) {
        case "unqueue":
          return rows.flatMap((row): SyncOperation[] =>
            one.ids.includes(row.id) ? [{ do: "queue", row }] : [],
          )
        case "offer":
          return [{ do: "dropOffer", offer: one.offer }]
        case "dropOffer": {
          const isTaken = isIn([one.offer])
          return offers.flatMap((offer): SyncOperation[] =>
            isTaken(offer) ? [{ do: "offer", offer }] : [],
          )
        }
        default:
          return []
      }
    })
  return { memory, isRecorded: false, putBack }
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
      if (!memory) return undefined
      const record = toAccountId(kind, edit.record)
      // A class without a name has no subject in an account.
      if (record === null) return undefined

      // The tasks of an event that is deleted come after it.
      const tasks = context.rows
        .slice(1)
        .map((task) => ({ kind: task.kind, record: String(task.row.uuid) }))
      const refs = [{ kind, record }, ...tasks]
      const refsHere = [{ kind, record: edit.record }, ...tasks]
      const unknown = refsHere.map((ref) => findUnknown(context, ref))
      const toRecord = createRowReader(tx)
      const records = context.rows.flatMap(({ kind: one, row }, index) => {
        return toRecord(one, row, unknown[index]) ?? []
      })
      const rows = readQueueOf(context, refs)
      const offers = readOffersOf(context, { kind, record }, refs)
      const operations = queueEdit(
        {
          do: action,
          kind,
          record,
          ...(action !== "delete" && {
            // What an undo brings back is already in the words of the account.
            fields: { ...toAccountFields(edit.fields), ...edit.unknown },
          }),
          ...(action === "create" && calendar !== undefined && { calendar }),
        } as Edit,
        {
          memory,
          rows,
          records,
          offers,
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
      return action === "delete"
        ? toDeletion(memory, operations, rows, offers)
        : undefined
    },

    /**
     * A deletion wins for ever in an account, even when no answer came back: what
     * comes back is a new item. After signing out with "keep" none was recorded, and
     * the account still has the item: it is put back as it was, with nothing to tell,
     * so what another device typed meanwhile stays the newer one.
     */
    bringBack(record, { memory, isRecorded, putBack }, context) {
      const present = readMemory(context)
      const isSameAccount = present?.account === memory?.account
      const isAsBefore =
        !isRecorded &&
        isSameAccount &&
        present?.status === memory?.status &&
        // Each sign-in gives it another time.
        present?.lastSyncAt === memory?.lastSyncAt
      if (isAsBefore && putBack.length > 0)
        writeOperations(
          context.tx,
          putBack,
          new Date(context.now),
          context.statements,
        )
      return {
        record: isAsBefore ? record : newId(),
        isAsBefore,
        isSameAccount,
      }
    },
  }
}
