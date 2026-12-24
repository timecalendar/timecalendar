import type { SyncState } from "@timecalendar/client-core/sync"
import { useEffect } from "react"
import { hasUnsent, keepsNothing } from "./accountState"

/** Asks before the tab closes, only when that would lose edits for good. */
export function useUnsentWarning(state: SyncState) {
  const wouldLose = keepsNothing(state) && hasUnsent(state)
  useEffect(() => {
    if (!wouldLose) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener("beforeunload", warn)
    return () => window.removeEventListener("beforeunload", warn)
  }, [wouldLose])
}
