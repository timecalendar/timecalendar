import type {
  AnyRecord,
  Download,
  OfferedText,
  QueueRow,
  RecordRef,
  Snapshot,
  SyncMemory,
  SyncStorage,
} from "@timecalendar/client-core/sync"
import { asc, sql } from "drizzle-orm"
import type { ExpoSQLiteDatabase } from "drizzle-orm/expo-sqlite"

import {
  offeredTexts,
  syncDownloadRecords,
  syncQueue,
  syncState,
} from "./schema"
import type { SyncOperationWriter } from "./sync-operations"
import { readRecords, toOperationHere } from "./sync-records"
import type { Writer } from "./write-records"

// Where the sync engine keeps its state on this phone (cloud sync, D03).

const parse = <T>(text: string): T => JSON.parse(text) as T

export function readMemory(tx: Writer): SyncMemory | null {
  const memory = tx.select().from(syncState).get()?.memory
  return memory ? parse<SyncMemory>(memory) : null
}

export const toQueueRow = ({
  sequence: _,
  changeId,
  ...row
}: typeof syncQueue.$inferSelect): QueueRow => ({
  ...row,
  id: changeId,
  action: row.action as QueueRow["action"],
  fields: parse(row.fields),
  replaces: parse(row.replaces),
  refused: parse(row.refused),
})

export const toOffer = (
  row: typeof offeredTexts.$inferSelect,
): OfferedText => ({
  ...row,
  fields: parse(row.fields),
  tasks: parse(row.tasks),
})

/**
 * Changes with every row that any code of this app writes, in any table: the app
 * has one connection to its file, and SQLite counts for it. So no write can be
 * forgotten here. It also changes when the timetable is refreshed: the engine
 * then only reads again.
 */
const readRevision = (tx: Writer): number =>
  tx
    .select({ count: sql<number>`total_changes()` })
    .from(sql`(select 1)`)
    .all()[0]!.count

function readSnapshot(
  tx: Writer,
  records: "all" | readonly RecordRef[],
): Snapshot {
  const state = tx.select().from(syncState).get()
  return {
    revision: readRevision(tx),
    memory: state?.memory ? parse<SyncMemory>(state.memory) : null,
    queue: tx
      .select()
      .from(syncQueue)
      .orderBy(asc(syncQueue.sequence))
      .all()
      .map(toQueueRow),
    records: readRecords(tx, records),
    download: state?.download ? parse<Download>(state.download) : null,
    offers: tx.select().from(offeredTexts).all().map(toOffer),
    setAside: state?.setAsideAt ? { savedAt: state.setAsideAt } : null,
  }
}

/**
 * Nothing here waits. Each call is done when it returns its promise, so calls take
 * effect in the order they were made: a joining that is cancelled right after a
 * page arrived finds the page and erases it.
 */
export function createSyncStorage(
  database: ExpoSQLiteDatabase,
  writeOperations: SyncOperationWriter,
): SyncStorage {
  return {
    keeps: "device",
    read: async (records) =>
      database.transaction((tx) => readSnapshot(tx, records)),
    readDownload: async () =>
      database
        .select()
        .from(syncDownloadRecords)
        .all()
        .map(({ content }) => parse<AnyRecord>(content)),
    apply: async (operations, revision) =>
      database.transaction((tx) => {
        if (readRevision(tx) !== revision) return "stale"
        const here = operations.map((operation) =>
          toOperationHere(tx, operation),
        )
        writeOperations(tx, here, new Date())
        return "applied"
      }),
  }
}
