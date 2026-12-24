import { useEffect, useRef } from "react"
import { AppState, type AppStateStatus } from "react-native"

import { isPassiveRefreshDue, useSyncCalendars } from "./sync"

// The startup sync trigger (design D5): a fire-and-forget sync kicked once at app
// start, mirroring `void runMigrations()` / `import "@/i18n"`. Because the sync is
// a hook (it wires the generated mutation), the startup trigger is this once-effect
// mounted in the root layout. A failed startup sync is SILENT (no surfaced error) —
// an offline launch shows the last-good rows; the visible error surface is the
// user-initiated pull-to-refresh on the calendar screen. The ref guards against a
// double-fire under React strict-mode / re-render.
//
// A return from the background refreshes the timetable again once it is 15
// minutes old, or 5 minutes after a failure (`freshness.ts` holds the rule and
// `sync.ts` records every refresh, whoever started it). It is just as silent.
// Only a `background → active` transition counts (the
// `useActivityForegroundRefresh` idiom): iOS raises `inactive → active` for a
// control-centre swipe, which is not a return to the app. An app iOS started in
// the background for a notification has its first opening counted as a return.
export function useStartupSync(): void {
  const { sync } = useSyncCalendars()
  // The latest `sync`, read from the AppState listener without re-subscribing.
  // Declared before the main effect, so it is current when that effect runs.
  const syncRef = useRef(sync)
  useEffect(() => {
    syncRef.current = sync
  }, [sync])
  const fired = useRef(false)

  useEffect(() => {
    let mounted = true
    let backgrounded = AppState.currentState === "background"

    const refresh = async (): Promise<void> => {
      await syncRef.current()
    }
    const refreshWhenDue = async (): Promise<void> => {
      const isDue = await isPassiveRefreshDue()
      if (!mounted) return
      if (AppState.currentState !== "active") {
        // The student left during the check: the next `active` checks again.
        backgrounded = true
        return
      }
      if (isDue) await refresh()
    }
    const ignoreFailure = (): void => undefined

    if (!fired.current) {
      fired.current = true
      refresh().catch(ignoreFailure)
    }

    const subscription = AppState.addEventListener(
      "change",
      (next: AppStateStatus) => {
        if (next === "background") {
          backgrounded = true
          return
        }
        if (next !== "active" || !backgrounded) return
        backgrounded = false
        refreshWhenDue().catch(ignoreFailure)
      },
    )
    return () => {
      mounted = false
      subscription.remove()
    }
  }, [])
}
