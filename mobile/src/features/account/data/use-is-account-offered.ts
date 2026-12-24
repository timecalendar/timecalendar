import { useSyncExternalStore } from "react"

import { useConfigurationRefresh, useOffer } from "./configuration"
import { phoneSession } from "./session"

/**
 * Whether this app may show the account at all: the row of Settings, the line of the
 * first launch and every route. Null while the first answer ever is on its way.
 *
 * A signed-in student keeps it whatever the server says, to sign out or delete the
 * account.
 */
export function useIsAccountOffered(): boolean | null {
  const { status } = useSyncExternalStore(
    phoneSession.subscribe,
    phoneSession.getState,
    phoneSession.getState,
  )
  const { isLoading } = useConfigurationRefresh()
  const offer = useOffer()

  if (status !== "signedOut") return true
  if (!offer && isLoading) return null
  return offer?.signIn ?? false
}
