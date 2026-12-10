import { useEffect, useRef } from "react"
import { AppState, type AppStateStatus } from "react-native"

import { type CalendarSyncOutcome, useSyncCalendars } from "./sync"

/** The minimum gap between two passive foreground retries. */
export const FOREGROUND_RETRY_COOLDOWN_MS = 5 * 60 * 1000

function needsRetry(outcome: CalendarSyncOutcome | undefined): boolean {
  if (outcome === undefined) return false
  return (
    outcome.status === "failed" ||
    (outcome.status === "events-ready" && outcome.metadata === "stale")
  )
}

// The startup sync trigger (design D5): a fire-and-forget sync kicked once at app
// start, mirroring `void runMigrations()` / `import "@/i18n"`. Because the sync is
// a hook (it wires the generated mutation), the startup trigger is this once-effect
// mounted in the root layout. A failed startup sync is SILENT (no surfaced error) —
// an offline launch shows the last-good rows; the visible error surface is the
// user-initiated pull-to-refresh on the calendar screen. The ref guards against a
// double-fire under React strict-mode / re-render.
//
// A launch that ended offline (or with stale calendar metadata) is retried
// PASSIVELY when the app returns from the background, at most once per
// FOREGROUND_RETRY_COOLDOWN_MS. Only a `background → active` transition counts
// (the `useActivityForegroundRefresh` idiom): iOS raises `inactive → active` for
// a control-centre swipe, which is not a return to the app. Once a pass
// succeeds, foreground returns stop syncing.
export function useStartupSync(): void {
  const { sync } = useSyncCalendars()
  // The latest `sync`, read from the AppState listener without re-subscribing.
  // Declared before the main effect, so it is current when that effect runs.
  const syncRef = useRef(sync)
  useEffect(() => {
    syncRef.current = sync
  }, [sync])
  const fired = useRef(false)
  const lastOutcome = useRef<CalendarSyncOutcome | undefined>(undefined)
  const lastAttemptAt = useRef(0)
  const inFlight = useRef(false)

  useEffect(() => {
    const run = (): void => {
      inFlight.current = true
      lastAttemptAt.current = Date.now()
      syncRef.current().then(
        (outcome) => {
          lastOutcome.current = outcome
          inFlight.current = false
        },
        () => {
          lastOutcome.current = { status: "failed", reason: "remote-read" }
          inFlight.current = false
        },
      )
    }

    if (!fired.current) {
      fired.current = true
      run()
    }

    let backgrounded = false
    const subscription = AppState.addEventListener(
      "change",
      (next: AppStateStatus) => {
        if (next === "background") {
          backgrounded = true
          return
        }
        if (next !== "active" || !backgrounded) return
        backgrounded = false
        if (inFlight.current || !needsRetry(lastOutcome.current)) return
        if (Date.now() - lastAttemptAt.current < FOREGROUND_RETRY_COOLDOWN_MS) {
          return
        }
        run()
      },
    )
    return () => subscription.remove()
  }, [])
}
