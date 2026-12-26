import { useEffect, useRef } from "react"
import { setMessageHeight } from "./messageHeight"

const DIALOG = '[aria-modal="true"]'
const TOASTS = "[data-sonner-toaster]"
const ACTION = `${TOASTS} [data-removed="false"] [data-action]`

/**
 * A dialog keeps the focus inside, and hides the rest of the page from screen
 * readers, the toasts too. With this, a toast is still said, and Tab reaches its
 * button: after the last control of the dialog, or at once when the focus is on
 * the dialog itself, which is where it goes when what was pressed is gone.
 * The listeners come before those of the dialogs, which open later.
 */
export function useToastsBesideDialogs() {
  const ref = useRef<HTMLElement>(null)

  useEffect(() => {
    const actionBesideDialog = () =>
      document.querySelector(DIALOG) &&
      document.querySelector<HTMLElement>(ACTION)

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Tab" || event.shiftKey) return
      const { activeElement } = document
      const isOnDialog = Array.from(document.querySelectorAll(DIALOG)).some(
        (dialog) => activeElement?.contains(dialog),
      )
      const action = isOnDialog && actionBesideDialog()
      if (!action) return
      event.preventDefault()
      event.stopImmediatePropagation()
      action.focus()
    }

    const onFocusIn = (event: FocusEvent) => {
      const { target, relatedTarget } = event
      if (!(target instanceof HTMLElement)) return
      if (target.closest(TOASTS)) {
        // The dialog would take the focus back.
        event.stopImmediatePropagation()
        return
      }
      // MUI ends each dialog with this element, to start again from the top.
      if (target.dataset.testid !== "sentinelEnd") return
      const action = actionBesideDialog()
      if (!action || !(relatedTarget instanceof HTMLElement)) return
      event.stopImmediatePropagation()
      // The toast gives the focus back to what had it before.
      relatedTarget.focus()
      action.focus()
    }

    document.addEventListener("keydown", onKeyDown, true)
    document.addEventListener("focusin", onFocusIn)
    return () => {
      document.removeEventListener("keydown", onKeyDown, true)
      document.removeEventListener("focusin", onFocusIn)
    }
  }, [])

  useEffect(() => {
    const section = ref.current
    if (!section) return
    const observer = new MutationObserver(() =>
      section.removeAttribute("aria-hidden"),
    )
    observer.observe(section, { attributeFilter: ["aria-hidden"] })
    return () => observer.disconnect()
  }, [])

  // Sonner writes the height of the front message on its list.
  useEffect(() => {
    const section = ref.current
    if (!section) return
    const observer = new MutationObserver(() => {
      const list = section.querySelector<HTMLElement>(TOASTS)
      const height = list?.style.getPropertyValue("--front-toast-height")
      setMessageHeight(parseFloat(height ?? "") || 0)
    })
    observer.observe(section, {
      subtree: true,
      childList: true,
      attributeFilter: ["style"],
    })
    return () => {
      observer.disconnect()
      setMessageHeight(0)
    }
  }, [])

  return ref
}
