import { useLayoutEffect, useState } from "react"

/** The body needs room for one field with its label and its help, in rem. */
const SMALLEST_BODY = 8

/** What stays in view of the head and the foot, in pixels. */
type Kept = { head: number; foot: number }
const NOTHING: Kept = { head: 0, foot: 0 }

const remInPixels = () =>
  parseFloat(getComputedStyle(document.documentElement).fontSize)

/** The head and the foot, unless they leave the body less than a field. */
const measure = (sheet: HTMLElement) => {
  const { clientWidth, clientHeight, children } = sheet
  const [head, body, foot] = Array.from(
    children,
    (part) => (part as HTMLElement).offsetHeight,
  )
  const needed = Math.min(body, SMALLEST_BODY * remInPixels())
  // A pixel for heights that are not whole.
  const isTooLow = clientHeight - head - foot < needed - 1
  const kept: Kept = isTooLow ? NOTHING : { head, foot }
  return { kept, room: [clientWidth, clientHeight, head, foot].join() }
}

/** Moves only the sheet, never the page behind. */
const showFocusedField = (sheet: HTMLElement, { head, foot }: Kept) => {
  const { activeElement } = document
  if (!sheet.contains(activeElement)) return
  if (!activeElement?.matches("input, textarea, select")) return
  const field = (
    activeElement.closest(".MuiFormControl-root") ?? activeElement
  ).getBoundingClientRect()
  const view = sheet.getBoundingClientRect()
  const over = field.top - (view.top + head)
  const under = field.bottom - (view.bottom - foot)
  // Both: a long text that already fills the sheet.
  if (over < 0 && under <= 0) sheet.scrollTop += over
  else if (under > 0 && over > 0) sheet.scrollTop += Math.min(under, over)
}

/**
 * A sheet has one thing that scrolls: itself. Its head and its foot stay in view
 * over the body, unless that would leave it less than a field: a small phone,
 * large text and a keyboard. The field with the focus stays in view when the
 * room of the body changes.
 */
export const useSheetScroll = () => {
  const [sheet, setSheet] = useState<HTMLElement | null>(null)
  const [{ head, foot }, setKept] = useState(NOTHING)

  useLayoutEffect(() => {
    if (!sheet || typeof ResizeObserver === "undefined") return
    let lastRoom = ""
    const update = () => {
      const { kept, room } = measure(sheet)
      setKept((last) =>
        last.head === kept.head && last.foot === kept.foot ? last : kept,
      )
      if (lastRoom && lastRoom !== room) showFocusedField(sheet, kept)
      lastRoom = room
    }
    update()
    const observer = new ResizeObserver(update)
    for (const element of [sheet, ...sheet.children]) observer.observe(element)
    return () => observer.disconnect()
  }, [sheet])

  return { sheetRef: setSheet, head, foot }
}
