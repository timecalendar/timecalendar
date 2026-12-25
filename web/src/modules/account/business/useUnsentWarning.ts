import type { SyncState } from "@timecalendar/client-core/sync"
import { useEffect } from "react"
import { wouldLoseEdits } from "./accountState"
import { isReloadAccepted } from "./reloadPage"

/** Asks before the tab closes, only when that would lose edits for good. */
export function useUnsentWarning(state: SyncState) {
  const wouldLose = wouldLoseEdits(state)
  useEffect(() => {
    if (!wouldLose) return
    const warn = (event: BeforeUnloadEvent) => {
      if (!isReloadAccepted()) event.preventDefault()
    }
    window.addEventListener("beforeunload", warn)
    return () => window.removeEventListener("beforeunload", warn)
  }, [wouldLose])
}
