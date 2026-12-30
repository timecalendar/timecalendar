import { useEffect, useState } from "react"
import {
  WorkspaceDialogs,
  type WorkspaceDialogsProps,
} from "./WorkspaceDialogs"

export type LiveWorkspaceDialogsProps = Omit<WorkspaceDialogsProps, "now">

/**
 * Supplies a live `now` clock to `WorkspaceDialogs` only while a time-sensitive
 * dialog (course search or tasks) is open, preventing idle 30 s ticks from
 * re-rendering the dialogs or recomputing searchable dates.
 */
export function LiveWorkspaceDialogs(props: LiveWorkspaceDialogsProps) {
  const active = props.dialogs.searchOpen || props.dialogs.tasksOpen
  const [now, setNow] = useState(() => new Date())

  useEffect(() => {
    if (!active) return
    const refresh = window.setTimeout(() => setNow(new Date()), 0)
    const id = window.setInterval(() => setNow(new Date()), 30_000)
    return () => {
      window.clearTimeout(refresh)
      window.clearInterval(id)
    }
  }, [active])

  return <WorkspaceDialogs {...props} now={now} />
}
