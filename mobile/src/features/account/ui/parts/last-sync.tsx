import { accountPart, SIGNED_IN } from "@/features/account/ui/account-part"

// T27. The last sync and what waits when all is well, and the support code.
function LastSync() {
  return null
}

export const lastSyncPart = accountPart("lastSync", SIGNED_IN, LastSync)
