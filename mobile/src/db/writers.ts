import type { QueueEdit } from "@timecalendar/client-core/sync"
import type { ExpoSQLiteDatabase } from "drizzle-orm/expo-sqlite"

import { createAccountHooks } from "./account-hooks"
import { newId } from "./id"
import { syncUnknown } from "./schema"
import { createSyncOperationWriter } from "./sync-operations"
import { createSyncStorage } from "./sync-storage"
import { createRecordWriter, type Transaction } from "./write-records"

/** Everything that writes what a student can edit, on one database. */
export function createWriters(
  database: ExpoSQLiteDatabase,
  queueEdit: QueueEdit,
) {
  const hooks = createAccountHooks({
    queueEdit,
    newId,
    writeOperations: (...args) => writeOperations(...args),
  })
  const recordWriter = createRecordWriter(database, hooks)
  const { writeOperations, placeLearned: placeAll } =
    createSyncOperationWriter(recordWriter)
  return {
    ...recordWriter,
    writeOperations,
    /**
     * For code that reads in order to write, first in its transaction: the start may
     * have failed to place what waits, and the columns are then older than the copies.
     * Without a copy it is one read. An error stops the work, which is tried again.
     */
    placeLearned: (tx: Transaction): void =>
      void recordWriter.writeDeviceData([{ do: "placeLearned" }], { tx }),
    /**
     * When the app starts, before a screen or the sync reads anything. A phone
     * without an account has nothing there: it reads one row that is not there. Gives
     * the fields that a column refused.
     */
    placeLearnedFields: (now: Date): string[] =>
      database.select().from(syncUnknown).limit(1).get()
        ? database.transaction((tx) => placeAll(tx, now))
        : [],
    syncStorage: createSyncStorage(database, writeOperations),
  }
}
