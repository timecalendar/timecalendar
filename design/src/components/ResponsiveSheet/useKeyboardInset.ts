import { useEffect, useState } from "react"

/** Less than that is a bar of the browser that comes or goes, in pixels. */
const SMALLEST_KEYBOARD = 100

/** What the keyboard of the phone covers, in pixels from the bottom of the page. */
const coveredBy = (viewport: VisualViewport) => {
  // A page that is zoomed in shows a part of itself too: no keyboard there.
  if (viewport.scale > 1.01) return 0
  const covered = window.innerHeight - viewport.height - viewport.offsetTop
  return covered < SMALLEST_KEYBOARD ? 0 : Math.round(covered)
}

/**
 * The height that the on-screen keyboard takes from the page. Browsers draw it
 * over the page, so what is fixed at the bottom would stay behind it.
 */
export const useKeyboardInset = (isActive: boolean) => {
  const [inset, setInset] = useState(0)
  useEffect(() => {
    const viewport = window.visualViewport
    if (!isActive || !viewport) return
    const measure = () => setInset(coveredBy(viewport))
    measure()
    viewport.addEventListener("resize", measure)
    viewport.addEventListener("scroll", measure)
    return () => {
      viewport.removeEventListener("resize", measure)
      viewport.removeEventListener("scroll", measure)
    }
  }, [isActive])
  return isActive ? inset : 0
}
