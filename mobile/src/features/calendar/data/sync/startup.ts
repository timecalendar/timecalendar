import { useEffect, useRef } from "react"
import { AppState, type AppStateStatus } from "react-native"

import { onOnlineRegained } from "@/api/query-managers"
import { findAll } from "@/features/calendar-sources/data/user-calendars"
import { readRefreshProblems } from "@/features/calendar-sources/data/user-calendars/refresh-problems"

import {
  cancelRevalidationFollowup,
  isPassiveRefreshDue,
  useSyncCalendars,
} from "./sync"

// The startup sync trigger (design D5): a fire-and-forget sync kicked once at app
// start, mirroring `void runMigrations()` / `import "@/i18n"`. Because the sync is
// a hook (it wires the generated mutation), the startup trigger is this once-effect
// mounted in the root layout. A failed startup sync leaves the last-good rows
// on screen. Only a calendar still awaiting its first download needs a notice.
// The ref guards against a double-fire under React strict-mode / re-render.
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
      await syncRef.current({ staleWhileRevalidate: true })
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

    // A paused mutation resumes on its own. A request that failed before
    // the phone noticed the outage needs another pass. Both join the same sync.
    const reconnect = onOnlineRegained(() => {
      void findAll()
        .then((calendars) => {
          const problems = readRefreshProblems()
          if (
            mounted &&
            calendars.some(
              (c) =>
                c.visible &&
                c.awaitingClasses &&
                !c.unavailableSince &&
                !problems.has(c.id),
            )
          )
            return refresh()
        })
        .catch(ignoreFailure)
    })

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
      cancelRevalidationFollowup()
      reconnect()
      subscription.remove()
    }
  }, [])
}
