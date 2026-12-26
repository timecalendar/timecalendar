import {
  type KeyboardEvent,
  type SyntheticEvent,
  useCallback,
  useEffect,
  useRef,
} from "react"

/** How long a page takes no answer, once it shows or changed. */
export const NEW_FOR_MS = 500

/** A key held down since the page before is not an answer. */
export const refuseHeldEnter = (event: KeyboardEvent) => {
  if (event.key === "Enter" && event.repeat) event.preventDefault()
}

/** The notes keep their lines, and a button of the form its own answer. */
export const refuseHeldEnterInFields = (event: KeyboardEvent) => {
  if (event.target instanceof HTMLInputElement) refuseHeldEnter(event)
}

/**
 * "Enregistrer" takes no press for a moment, once the student is back on it from the page
 * that was over the form, or from an answer that saved nothing. That press, and a key that
 * is held down, were for the page before.
 */
export function useSaveGuard(isCovered: boolean) {
  const backAt = useRef(Number.NEGATIVE_INFINITY)
  const wait = useCallback(() => {
    backAt.current = performance.now()
  }, [])
  // Before the button has the focus again.
  useEffect(() => (isCovered ? wait : undefined), [isCovered, wait])
  return {
    wait,
    /** Gives whether the form can be saved now. */
    takes: (event: SyntheticEvent) => {
      const isTaken = performance.now() - backAt.current >= NEW_FOR_MS
      if (!isTaken) event.preventDefault()
      return isTaken
    },
  }
}
