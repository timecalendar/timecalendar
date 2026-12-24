import { useLocalSearchParams } from "expo-router"

import { useAccount } from "@/features/account/data"

import { accountRoute } from "./account-route"
import { JoiningContent } from "./joining/joining-content"

// T28. The question after a sign-in, and its end. A route and not a part of the
// account screen, because the first launch opens it too, with `?firstLaunch=1`.
function JoiningSheetContent() {
  const { client, identity } = useAccount()
  const { firstLaunch } = useLocalSearchParams<{ firstLaunch?: string }>()
  return (
    <JoiningContent
      client={client}
      identity={identity}
      endsFirstLaunch={firstLaunch === "1"}
    />
  )
}

export const JoiningSheet = accountRoute(JoiningSheetContent)
