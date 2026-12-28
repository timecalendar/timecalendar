import type { SyncClient } from "@timecalendar/client-core/sync"

import { closeAccountDeleted } from "@/features/account/data/leaving"
import { recordUnknownError } from "@/firebase"

/** "This account was deleted" was read, on Home or on the account screen. */
export const closeDeleted = (client: SyncClient): void =>
  void closeAccountDeleted(client).catch((error: unknown) =>
    recordUnknownError(error, "account/close-deleted"),
  )
