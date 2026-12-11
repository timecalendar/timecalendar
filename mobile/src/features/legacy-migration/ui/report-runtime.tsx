import { useEffect } from "react"
import { AppState } from "react-native"

import { deliverMigrationReports } from "@/features/legacy-migration/data/runtime"

const RETRY_INTERVAL_MS = 60_000

// Delivers the legacy-migration report outbox at launch, on every foreground,
// and every minute while something is still owed. Once a delivery reports the
// outbox idle the timer stops, so a settled install no longer wakes SQLite
// every minute (G3-Mi7); a later foreground that finds work restarts it.
export function MigrationReportRuntime() {
  useEffect(() => {
    let mounted = true
    let lastState = AppState.currentState
    let needsRetry = false
    let interval: ReturnType<typeof setInterval> | undefined
    const stopPolling = () => {
      if (interval === undefined) return
      clearInterval(interval)
      interval = undefined
    }
    const keepPolling = () => {
      if (!mounted || interval !== undefined || lastState !== "active") return
      interval = setInterval(deliver, RETRY_INTERVAL_MS)
    }
    function deliver() {
      void deliverMigrationReports().then(
        (idle) => {
          needsRetry = !idle
          if (idle) stopPolling()
          else keepPolling()
        },
        // A throw is not proof of an empty outbox: keep retrying.
        () => {
          needsRetry = true
          keepPolling()
        },
      )
    }
    deliver()
    const subscription = AppState.addEventListener("change", (state) => {
      const returningFromBackground = lastState === "background"
      lastState = state
      if (state !== "active") {
        stopPolling()
      } else {
        if (needsRetry) keepPolling()
        if (returningFromBackground) deliver()
      }
    })
    return () => {
      mounted = false
      stopPolling()
      subscription.remove()
    }
  }, [])
  return null
}
