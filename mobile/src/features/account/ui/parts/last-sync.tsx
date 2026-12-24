import { accountPart, SIGNED_IN } from "@/features/account/ui/account-part"
import { LastSync } from "@/features/account/ui/shared/last-sync"

export const lastSyncPart = accountPart("lastSync", SIGNED_IN, LastSync)
