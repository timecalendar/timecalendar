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
    room: [clientWidth, clientHeight, head, foot].join(),
  }
}

/** Around a control, so that the ring of the focus or of a choice shows. */
const RING = 8

/**
 * Moves only the sheet, never the page behind. A field stays in view when the
 * room changes. Another control was only tapped, and the student may have
 * scrolled away since: it moves only when the title comes back over it.
 */
const showFocused = (
  sheet: HTMLElement,
  { head, foot }: typeof NOTHING,
  isHeadBack: boolean,
) => {
  const { activeElement } = document
  // The answers stay where they are.
  if (!activeElement || !sheet.children[1]?.contains(activeElement)) return
  const isField = activeElement.matches("input, textarea, select")
  if (!isField && !isHeadBack) return
  const control = (
    (isField && activeElement.closest(".MuiFormControl-root")) ||
    activeElement
  ).getBoundingClientRect()
  const ring = isField ? 0 : RING
  const view = sheet.getBoundingClientRect()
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
export const useSheetScroll = () => {
  const [sheet, setSheet] = useState<HTMLElement | null>(null)
  const [{ head, foot }, setKept] = useState(NOTHING)

  useLayoutEffect(() => {
    if (!sheet || typeof ResizeObserver === "undefined") return
    let last: ReturnType<typeof measure> | undefined
    const update = () => {
      const now = measure(sheet)
      setKept(now.kept)
      if (last && last.room !== now.room)
        showFocused(sheet, now.kept, now.kept.head > last.kept.head)
      last = now
    }
    update()
    const observer = new ResizeObserver(update)
    for (const element of [sheet, ...sheet.children]) observer.observe(element)
    return () => observer.disconnect()
  }, [sheet])

  return { sheetRef: setSheet, head, foot }
}
