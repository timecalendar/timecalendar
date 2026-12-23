import { useEffect, useState } from "react"
import { useWorkspaceStore } from "../../store/calendarStore"
import { TimetableScreenUI } from "../TimetableScreenUI"
import { WorkspaceLoadingUI } from "./WorkspaceLoadingUI"
import { WorkspaceNotices } from "./WorkspaceNotices"

const SLOW_AFTER_MS = 10_000

/**
 * Until the saved calendars are known. When that never comes, the student can
 * reload: an empty workspace would look like everything was lost.
 */
export function WorkspaceLoading() {
  const outdated = useWorkspaceStore((state) => state.outdated)
  const [slow, setSlow] = useState(false)

  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), SLOW_AFTER_MS)
    return () => clearTimeout(timer)
  }, [])

  return (
    <TimetableScreenUI>
      <WorkspaceNotices withoutStorage />
      <WorkspaceLoadingUI
        // The banner of an outdated page already offers it.
        slow={slow && !outdated}
        onReload={() => window.location.reload()}
      />
    </TimetableScreenUI>
  )
}
