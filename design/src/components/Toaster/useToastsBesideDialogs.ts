import { useEffect, useRef } from "react"
import { setMessageHeight } from "./messageHeight"

const DIALOG = '[aria-modal="true"]'
const TOASTS = "[data-sonner-toaster]"
const ACTION = `${TOASTS} [data-removed="false"][data-visible="true"] [data-action]`

/** The buttons of the toasts, from the newest one. */
const actions = () => Array.from(document.querySelectorAll<HTMLElement>(ACTION))

/**
 * MUI puts these elements around what an open dialog holds: one that gets the
 * focus gives it to the first control, or to the last one with Shift. A menu has
 * them too, and is left alone. The dialog opened last has the focus.
 */
const edgeOfDialog = (edge: "sentinelStart" | "sentinelEnd") =>
  Array.from(
    document.querySelectorAll<HTMLElement>(
      `.MuiModal-root:has(${DIALOG}) > [data-testid="${edge}"][tabindex="0"]`,
    ),
  ).at(-1)

/**
 * A dialog keeps the focus inside, and hides the rest of the page from screen
 * readers, the toasts too. With this, a toast is still said, and the buttons of
 * the toasts are stops of the dialog: between its last control and its first
 * one, both ways. Tab goes there at once when the focus is on the dialog itself,
 * which is where it goes when what was pressed is gone.
 * The listeners come before those of the dialogs, which open later.
 */
export function useToastsBesideDialogs() {
  const ref = useRef<HTMLElement>(null)

  useEffect(() => {
    let isBackwards = false

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Tab") return
      isBackwards = event.shiftKey
      if (isBackwards) return
      const { activeElement } = document
      const isOnDialog = Array.from(document.querySelectorAll(DIALOG)).some(
        (dialog) => activeElement?.contains(dialog),
      )
      const action = isOnDialog && actions()[0]
      if (!action) return
      event.preventDefault()
      event.stopImmediatePropagation()
      action.focus()
    }

    // From the last toast the browser would go to the page behind the dialog. This
    // one comes after the listeners of the dialog, which note the way Tab goes.
    const onToastKeyDown = (event: KeyboardEvent) => {
      const { activeElement } = document
      if (event.key !== "Tab" || !(activeElement instanceof HTMLElement)) return
      if (!activeElement.closest(TOASTS)) return
      const edge = edgeOfDialog(isBackwards ? "sentinelEnd" : "sentinelStart")
      if (!edge) return
      event.preventDefault()
      const isNext = (action: HTMLElement) =>
        activeElement.compareDocumentPosition(action) &
        (isBackwards
          ? Node.DOCUMENT_POSITION_PRECEDING
          : Node.DOCUMENT_POSITION_FOLLOWING)
      const next = isBackwards
        ? actions().findLast(isNext)
        : actions().find(isNext)
      if (next) {
        next.focus()
        return
      }
      // Sonner gives the focus back to what had it before, so that comes first.
      activeElement.blur()
      edge.focus()
    }

    const onFocusIn = (event: FocusEvent) => {
      const { target, relatedTarget } = event
      if (!(target instanceof HTMLElement)) return
      if (target.closest(TOASTS)) {
        // The dialog would take the focus back.
        event.stopImmediatePropagation()
        return
      }
      // The edge that Tab meets on its way out of the dialog.
      if (
        target !== edgeOfDialog(isBackwards ? "sentinelStart" : "sentinelEnd")
      )
        return
      const action = actions().at(isBackwards ? -1 : 0)
      if (!action || !(relatedTarget instanceof HTMLElement)) return
      event.stopImmediatePropagation()
      // The toast gives the focus back to what had it before.
      relatedTarget.focus()
      action.focus()
    }

    document.addEventListener("keydown", onKeyDown, true)
    document.addEventListener("keydown", onToastKeyDown)
    document.addEventListener("focusin", onFocusIn)
    return () => {
      document.removeEventListener("keydown", onKeyDown, true)
      document.removeEventListener("keydown", onToastKeyDown)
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
