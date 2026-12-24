import type { SyncState } from "@timecalendar/client-core/sync"

/** "This account was deleted", and what became of the data here. */
export const deletedElsewhereKey = ({
  isDataKept,
}: Extract<SyncState, { status: "accountDeleted" }>) =>
  isDataKept ? "delete.elsewhereKept" : "delete.elsewhere"
