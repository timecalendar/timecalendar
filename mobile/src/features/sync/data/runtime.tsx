import type { SyncClient, SyncStatus } from "@timecalendar/client-core/sync"
import { useEffect, useRef } from "react"
import { AppState } from "react-native"

import { onOnlineRegained } from "@/api/query-managers"
import { useAccount } from "@/features/account/data"
import {
  type CalendarSyncOutcome,
  useSyncCalendars,
} from "@/features/calendar/data"

import { type Arrivals, setJoinedClasses, watchArrivals } from "./arrivals"
import { setAccountCheck } from "./pull"
import { createSyncRunner, isSyncing } from "./runner"
import { hasUnsentEdit, onUnsentEdit } from "./unsent"

/** Follows the account of this phone until the function returned is called. */
export function startSync(
  client: SyncClient,
  refreshTimetable: () => Promise<CalendarSyncOutcome>,
): () => void {
  let status: SyncStatus | null = null
  let endJoining: (() => Arrivals) | null = null
  const runner = createSyncRunner({
    client: {
      getState: client.getState,
      syncNow: async () => {
        const follow = watchArrivals(refreshTimetable)
        try {
          return await client.syncNow()
        } finally {
          // Also after a failure: some pages may have arrived.
          void follow()
        }
      },
    },
    hasUnsent: hasUnsentEdit,
    // iOS can start the app in the background: its first opening is a return.
    isAway: AppState.currentState === "background",
  })

  const followStatus = () => {
    const previous = status
    status = client.getState().status
    if (status === previous) return
    if (status === "joining") endJoining = watchArrivals(refreshTimetable)
    else if (endJoining) {
      setJoinedClasses(endJoining())
      endJoining = null
    }
    // The app starts, or the student has just joined.
    if (isSyncing(status) && !(previous && isSyncing(previous))) runner.check()
  }

  followStatus()
  setAccountCheck(runner.check)
  const stops = [
    client.subscribe(followStatus),
    onOnlineRegained(runner.check),
    onUnsentEdit(runner.edited),
  ]
  // iOS says `inactive` for the control centre, which is not leaving.
  let isAway = AppState.currentState === "background"
  const appState = AppState.addEventListener("change", (next) => {
    if (next === "background") {
      isAway = true
      runner.left()
    } else if (next === "active" && isAway) {
      isAway = false
      runner.returned()
    }
  })
  return () => {
    setAccountCheck(null)
    runner.stop()
    for (const stop of stops) stop()
    appState.remove()
  }
}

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
