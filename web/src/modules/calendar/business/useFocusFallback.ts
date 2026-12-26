import { useEffect, useRef, type RefObject } from "react"

/** A dialog fades, and the timetable follows an edit a moment after it. */
const SETTLED_AFTER_MS = 400

/**
 * A closed dialog gives the focus back to what opened it. When that is gone (a
 * removed event, the welcome screen after a first event or calendar), the focus
 * goes to the target, so that the keyboard does not start again from the top.
 */
export function useFocusFallback(
  target: RefObject<HTMLElement | null>,
  dialogOpen: boolean,
) {
  const wasOpen = useRef(false)
  useEffect(() => {
    const closed = wasOpen.current && !dialogOpen
    wasOpen.current = dialogOpen
    if (!closed) return
    const timer = setTimeout(() => {
      if (document.activeElement === document.body) target.current?.focus()
    }, SETTLED_AFTER_MS)
    return () => clearTimeout(timer)
  }, [target, dialogOpen])
}
