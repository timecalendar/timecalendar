import type { SyncClient } from "@timecalendar/client-core/sync"
import { useEffect, useRef } from "react"

import { useAccount } from "@/features/account/data"
import { useSyncCalendars } from "@/features/calendar/data"

import { startSync } from "./start-sync"

/**
 * Mounted once, inside the provider of the account. Without an account it renders
 * nothing and starts nothing: no timer, no listener but the one of the account.
 */
export function SyncRuntime() {
  const { client, state } = useAccount()
  return state.status === "signedOut" ? null : <Syncing client={client} />
}

function Syncing({ client }: { client: SyncClient }) {
  const { sync } = useSyncCalendars()
  // The latest one, without starting again at each render.
  const syncRef = useRef(sync)
  useEffect(() => {
    syncRef.current = sync
  }, [sync])
  useEffect(
    () =>
      // The refresh of the app's start may have read the calendars before.
      startSync(client, () => syncRef.current({ freshAfterCurrent: true })),
    [client],
  )
  return null
}
