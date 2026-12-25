import { useEffect, useRef } from "react"
import type { WorkspaceEvent } from "../types"
import type { EventSelection } from "./useEventSelection"

/** What was pressed is gone, or is a toast that is about to go. */
const isFocusLost = () => {
  const { activeElement } = document
  return (
    activeElement === null ||
    activeElement === document.body ||
    activeElement.closest("[data-sonner-toaster]") !== null
  )
}

/**
 * Where the keyboard goes once a class is hidden. Its details close, and would
 * give the focus back to a class that is no longer on the screen: the timetable
 * takes it instead, and again when the undo brings the class back.
 */
export function useFocusAfterHiding(
  events: readonly WorkspaceEvent[],
  { open, selectedEvent, closeEvent }: EventSelection,
) {
  const timetableRef = useRef<HTMLElement>(null)
  const isLeaving = useRef(false)
  /** Hidden from their details, and not back yet. */
  const hiddenKeys = useRef(new Set<string>())
  const key = selectedEvent?.key

  useEffect(() => {
    if (open || !isLeaving.current) return
    if (events.some((event) => event.key === key)) return
    isLeaving.current = false
    timetableRef.current?.focus()
  }, [events, key, open])

  useEffect(() => {
    const back = events.filter((event) => hiddenKeys.current.has(event.key))
    if (isLeaving.current || back.length === 0) return
    for (const event of back) hiddenKeys.current.delete(event.key)
    if (isFocusLost()) timetableRef.current?.focus()
  }, [events])

  return {
    timetableRef,
    onHidden: () => {
      isLeaving.current = true
      if (key !== undefined) hiddenKeys.current.add(key)
      closeEvent()
    },
  }
}
