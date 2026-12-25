import type { SyncClient } from "@timecalendar/client-core/sync"

import { recordUnknownError } from "@/firebase"

/** "This account was deleted" was read, on Home or on the account screen. */
export const closeDeleted = (client: SyncClient): void =>
  void client
    .closeAccountDeleted()
    .catch((error: unknown) =>
      recordUnknownError(error, "account/close-deleted"),
    )
