import { and, db, eq, isNull, subscribeToTableChanges, syncQueue } from "@/db"

/** Whether an edit waits: neither accepted nor refused by the account. */
export const hasUnsentEdit = (): boolean =>
  db
    .select({ sequence: syncQueue.sequence })
    .from(syncQueue)
    .where(and(isNull(syncQueue.accepted), eq(syncQueue.refused, "[]")))
    .limit(1)
    .all().length > 0

/**
 * Calls `listener` once after each burst of edits. The engine writes in the queue
 * too: once everything is sent, its own writes call nobody.
 */
export const onUnsentEdit = (listener: () => void): (() => void) =>
  subscribeToTableChanges([syncQueue], () => {
    if (hasUnsentEdit()) listener()
  })
