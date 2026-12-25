import {
  type Edit,
  isKnownKind,
  KINDS,
  type OfferedText,
  type QueueEdit,
  type QueueRow,
  type RecordRef,
  type SyncMemory,
  type SyncOperation,
} from "@timecalendar/client-core/sync"
import { and, eq, sql } from "drizzle-orm"

import { canonicalJson, type Fields, type Row } from "./record-kinds"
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

/** What a deletion took from the queue and from the offers, for its undo. */
function toDeletion(
  memory: SyncMemory,
  operations: readonly SyncOperation[],
  rows: readonly QueueRow[],
  offers: readonly OfferedText[],
): Deletion {
  return {
    memory,
    isRecorded: operations.some((one) => one.do === "queue"),
    rows,
    offers: [...operations]
      .reverse()
      .flatMap((one): readonly SyncOperation[] => {
        if (one.do === "offer") return [{ do: "dropOffer", offer: one.offer }]
        if (one.do !== "dropOffer") return []
        const isDropped = isIn([one.offer])
        return offers.flatMap((offer): SyncOperation[] =>
          isDropped(offer) ? [{ do: "offer", offer }] : [],
        )
      }),
  }
}

/** A repair of a text counts too: it can hold words that only this phone has. */
function isTyped({ kind, at }: QueueRow, field: string): boolean {
  const texts: readonly string[] = isKnownKind(kind)
    ? KINDS[kind].offeredBack
    : []
  return at !== null || texts.includes(field)
}

/** An edit of the student waited, and the item that is here again lacks it. */
const isEditLost = (
  rows: readonly QueueRow[],
  before: Fields,
  here: Fields,
): boolean =>
  rows.some(
    (row) =>
      row.accepted === null &&
      row.fields.some(
        (field) =>
          isTyped(row, field) &&
          canonicalJson(before[field] ?? null) !==
            canonicalJson(here[field] ?? null),
      ),
  )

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
     * so what another device typed meanwhile stays the newer one. When the account
     * sent it back first, it stays, and an edit it does not have comes back beside it.
     */
    bringBack({ kind, record, fields, here }, deletion, context) {
      const { memory, isRecorded, offers } = deletion
      const rows = deletion.rows.filter(isIn([{ kind, record }]))
      if (here && !isEditLost(rows, fields, here)) return null
      const present = readMemory(context)
      const isSameAccount = present?.account === memory?.account
      const isAsBefore =
        !here &&
        !isRecorded &&
        isSameAccount &&
        present?.status === memory?.status &&
        // Each sign-in gives it another time.
        present?.lastSyncAt === memory?.lastSyncAt
      if (isAsBefore)
        writeOperations(
          context.tx,
          [...rows.map((row) => ({ do: "queue", row }) as const), ...offers],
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
