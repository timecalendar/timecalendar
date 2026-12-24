import { useEffect, useRef } from "react"
import type { WorkspaceEvent } from "../types"
import type { EventSelection } from "./useEventSelection"

/**
 * Where the keyboard goes once a class is hidden. Its details close, and would
 * give the focus back to a class that is no longer on the screen: the timetable
 * takes it instead.
 */
export function useFocusAfterHiding(
  events: readonly WorkspaceEvent[],
  { open, selectedEvent, closeEvent }: EventSelection,
) {
  const timetableRef = useRef<HTMLElement>(null)
  const isLeaving = useRef(false)
  const key = selectedEvent?.key

  useEffect(() => {
    if (open || !isLeaving.current) return
    if (events.some((event) => event.key === key)) return
    isLeaving.current = false
    timetableRef.current?.focus()
  }, [events, key, open])

  return {
    timetableRef,
    onHidden: () => {
      isLeaving.current = true
      closeEvent()
    },
  }
}
