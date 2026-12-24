import type { QueueEdit } from "@timecalendar/client-core/sync"
import type { ExpoSQLiteDatabase } from "drizzle-orm/expo-sqlite"

import { createAccountHooks } from "./account-hooks"
import { newId } from "./id"
import { createSyncOperationWriter } from "./sync-operations"
import { createSyncStorage } from "./sync-storage"
import { createRecordWriter } from "./write-records"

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
  const writeOperations = createSyncOperationWriter(recordWriter)
  return {
    ...recordWriter,
    writeOperations,
    syncStorage: createSyncStorage(database, writeOperations),
  }
}
