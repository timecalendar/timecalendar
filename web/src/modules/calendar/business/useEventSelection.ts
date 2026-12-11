import { useCallback, useMemo, useState } from "react"
import type { WorkspaceEvent } from "../types"
import { eventInterval } from "./dateHelpers"

/**
 * The course shown in the detail sheet. The sheet keeps its event while it
 * closes, and follows the event's latest version (a renamed subject, an exam
 * override) while it is open.
 */
export function useEventSelection(
  events: readonly WorkspaceEvent[],
  goTo: (date: Date) => void,
) {
  const [selected, setSelected] = useState<{
    event: WorkspaceEvent | null
    open: boolean
  }>({ event: null, open: false })

  const selectedEvent = useMemo(() => {
    const { event } = selected
    if (!event) return null
    return events.find((item) => item.key === event.key) ?? event
  }, [events, selected])

  const openEvent = useCallback((event: WorkspaceEvent) => {
    setSelected({ event, open: true })
  }, [])
  const closeEvent = useCallback(
    () => setSelected((current) => ({ ...current, open: false })),
    [],
  )
  // Search, the next course card: show the course's day, then its details.
  const revealEvent = useCallback(
    (event: WorkspaceEvent) => {
      goTo(eventInterval(event).start)
      openEvent(event)
    },
    [goTo, openEvent],
  )

  return {
    selectedEvent,
    open: selected.open,
    openEvent,
    closeEvent,
    revealEvent,
  }
}

export type EventSelection = ReturnType<typeof useEventSelection>
