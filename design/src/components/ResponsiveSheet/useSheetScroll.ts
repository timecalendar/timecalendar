import { useLayoutEffect, useState } from "react"

/** The body needs room for one field with its label and its help, in rem. */
const SMALLEST_BODY = 8

/** What stays in view of the head and the foot, in pixels. */
const NOTHING = { head: 0, foot: 0 }

const remInPixels = () =>
  parseFloat(getComputedStyle(document.documentElement).fontSize)

/** The head and the foot, unless they leave the body less than a field. */
const measure = (sheet: HTMLElement) => {
  const { clientWidth, clientHeight, children } = sheet
  // Always these three: without answers, the foot is there and empty.
  const [head = 0, body = 0, foot = 0] = Array.from(
    children,
    (part) => part.clientHeight,
  )
  const needed = Math.min(body, SMALLEST_BODY * remInPixels())
  // A pixel for heights that are not whole.
  const isTooLow = clientHeight - head - foot < needed - 1
  return {
    kept: isTooLow ? NOTHING : { head, foot },
    width: clientWidth,
    height: clientHeight,
    room: [clientWidth, clientHeight, head, foot].join(),
  }
}

type Measure = ReturnType<typeof measure>

/** Around a control, so that the ring of the focus or of a choice shows. */
const RING = 8

/**
 * Moves only the sheet, never the page behind. A field that was in view stays in
 * view when the room changes, and a turned phone shows it again: the student may
 * have scrolled away from it, to the answers. Another control was only tapped: it
 * moves only when the title comes back over it.
 */
const showFocused = (sheet: HTMLElement, last: Measure, now: Measure) => {
  const { activeElement } = document
  // The answers stay where they are.
  if (!activeElement || !sheet.children[1]?.contains(activeElement)) return
  const isField = activeElement.matches("input, textarea, select")
  const { head, foot } = now.kept
  const control = (
    (isField && activeElement.closest(".MuiFormControl-root")) ||
    activeElement
  ).getBoundingClientRect()
  const ring = isField ? 0 : RING
  const view = sheet.getBoundingClientRect()
  const wasInView =
    control.bottom > view.top + last.kept.head &&
    control.top < view.top + last.height - last.kept.foot
  const isShown = isField
    ? wasInView || now.width !== last.width
    : head > last.kept.head
  if (!isShown) return
  const over = control.top - ring - (view.top + head)
  const under = control.bottom + ring - (view.bottom - foot)
  // Both: a long text that already fills the sheet.
  if (over < 0 && under <= 0) sheet.scrollTop += over
  else if (under > 0 && over > 0) sheet.scrollTop += Math.min(under, over)
}

/**
 * A sheet has one thing that scrolls: itself. Its head and its foot stay in view
 * over the body, unless that would leave it less than a field: when the keyboard
 * leaves too little room, for example on a small phone or with large text.
 */
export const useSheetScroll = (sheet: HTMLElement | null) => {
  const [{ head, foot }, setKept] = useState(NOTHING)

  useLayoutEffect(() => {
    if (!sheet || typeof ResizeObserver === "undefined") return
    let last: Measure | undefined
    const update = () => {
      const now = measure(sheet)
      setKept(now.kept)
      if (last && last.room !== now.room) showFocused(sheet, last, now)
      last = now
    }
    update()
    const observer = new ResizeObserver(update)
    for (const element of [sheet, ...sheet.children]) observer.observe(element)
    return () => observer.disconnect()
  }, [sheet])

  return { head, foot }
}
