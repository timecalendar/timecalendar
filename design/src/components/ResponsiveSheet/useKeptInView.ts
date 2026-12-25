import { useLayoutEffect, useState } from "react"

/** The body needs room for one field with its label and its help, in rem. */
const SMALLEST_BODY = 8

/** What stays in view of the head and the foot, in pixels. */
const NOTHING = { head: 0, foot: 0 }

const remInPixels = () =>
  parseFloat(getComputedStyle(document.documentElement).fontSize)

/** The head and the foot, unless they leave the body less than a field. */
const measure = ({ clientHeight, children }: HTMLElement) => {
  // Always these three: without answers, the foot is there and empty.
  const [head = 0, body = 0, foot = 0] = Array.from(
    children,
    (part) => part.clientHeight,
  )
  const needed = Math.min(body, SMALLEST_BODY * remInPixels())
  // A pixel for heights that are not whole.
  const isTooLow = clientHeight - head - foot < needed - 1
  return isTooLow ? NOTHING : { head, foot }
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
    return () => observer.disconnect()
  }, [sheet])

  return kept
}
