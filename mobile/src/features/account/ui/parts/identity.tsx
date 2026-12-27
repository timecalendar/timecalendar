import type { SyncState } from "@timecalendar/client-core/sync"

import { useAccount } from "@/features/account/data"
import { accountPart, SIGNED_IN } from "@/features/account/ui/account-part"
import { AccountCard } from "@/features/account/ui/shared/account-card"

// T25 and T27. The account and its last sync, always on top once signed in.
function Identity({ state }: { state: SyncState }) {
  return <AccountCard identity={useAccount().identity} state={state} />
}

export const identityPart = accountPart(
  "identity",
  ["joining", ...SIGNED_IN],
  Identity,
)
