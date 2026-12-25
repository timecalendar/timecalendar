import { useLayoutEffect, useState } from "react"

/** The body needs room for one field with its label and its help, in rem. */
const SMALLEST_BODY = 8

/** What stays in view of the head and the foot, in pixels. */
const NOTHING = { head: 0, foot: 0 }

const remInPixels = () =>
  parseFloat(getComputedStyle(document.documentElement).fontSize)

/**
 * What a keyboard on the screen takes at least, in pixels. The bars of a browser
 * take about 100 and the bar of a hardware keyboard about 60. The smallest
 * keyboard seen, on a turned phone, takes 237.
 */
const SMALLEST_KEYBOARD = 150

const isKeyboardOpen = () => {
  const { visualViewport } = window
  if (!visualViewport) return false
  // A page that is zoomed in shows less of itself, without a keyboard.
  const shown = visualViewport.height * visualViewport.scale
  return document.documentElement.clientHeight - shown > SMALLEST_KEYBOARD
}

/**
 * The head and the foot, unless they leave the body less than a field. The foot
 * is behind an open keyboard: there it would only cover a field, which Safari
 * then skips when the student goes to the next one.
 */
const measure = ({ clientHeight, children }: HTMLElement) => {
  // Always these three: without answers, the foot is there and empty.
  const [head = 0, body = 0, foot = 0] = Array.from(
    children,
    (part) => part.clientHeight,
  )
  const needed = Math.min(body, SMALLEST_BODY * remInPixels())
  // A pixel for heights that are not whole.
  const isTooLow = clientHeight - head - foot < needed - 1
  if (isTooLow) return NOTHING
  return { head, foot: isKeyboardOpen() ? 0 : foot }
}

/**
 * A sheet has one thing that scrolls: itself. Its head and its foot stay in view
 * over the body, unless that would leave it less than a field: on a small or
 * turned phone with large text.
 */
export const useKeptInView = (sheet: HTMLElement | null) => {
  const [kept, setKept] = useState(NOTHING)

  useLayoutEffect(() => {
    if (!sheet || typeof ResizeObserver === "undefined") return
    const update = () => {
      const { head, foot } = measure(sheet)
      setKept((last) =>
        last.head === head && last.foot === foot ? last : { head, foot },
      )
    }
    update()
    const observer = new ResizeObserver(update)
    for (const element of [sheet, ...sheet.children]) observer.observe(element)
    const { visualViewport } = window
    visualViewport?.addEventListener("resize", update)
    return () => {
      observer.disconnect()
      visualViewport?.removeEventListener("resize", update)
    }
  }, [sheet])

  return kept
}
