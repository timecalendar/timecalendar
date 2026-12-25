import type { SetAside } from "@timecalendar/client-core/sync"

import { useAccount } from "@/features/account/data"
import { accountPart } from "@/features/account/ui/account-part"
import { CopySetAsideRow } from "@/features/account/ui/leaving"

// The data that [Do not add] set aside. Signed in, the sheet of signing out offers it.
function CopySetAside({ state }: { state: { setAside: SetAside | null } }) {
  const { client } = useAccount()
  return state.setAside ? (
    <CopySetAsideRow client={client} setAside={state.setAside} />
  ) : null
}

export const copySetAsidePart = accountPart(
  "copySetAside",
  ["signedOut", "accountDeleted"],
  CopySetAside,
)
