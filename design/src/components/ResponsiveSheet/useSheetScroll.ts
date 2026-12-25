import { useEffect, useLayoutEffect, useState } from "react"

/** The body needs room for one field with its label and its help, in rem. */
const SMALLEST_BODY = 8

const remInPixels = () =>
  parseFloat(getComputedStyle(document.documentElement).fontSize)

/** Whether the title and the answers leave too little of the sheet to its body. */
const isTooLow = (body: HTMLElement, sheet: HTMLElement) => {
  const { maxHeight, paddingBottom } = getComputedStyle(sheet)
  const last = sheet.lastElementChild as HTMLElement
  const under =
    last.offsetTop +
    last.offsetHeight -
    (body.offsetTop + body.offsetHeight) +
    parseFloat(paddingBottom)
  const room = parseFloat(maxHeight) - body.offsetTop - under
  const needed = Math.min(body.scrollHeight, SMALLEST_BODY * remInPixels())
  // A pixel for heights that are not whole.
  return room < needed - 1
}

/** Moves only what scrolls in the sheet, never the page behind. */
const showFocusedField = (body: HTMLElement, scroller: HTMLElement) => {
  const { activeElement } = document
  if (!body.contains(activeElement)) return
  if (!activeElement?.matches("input, textarea, select")) return
  const field = (
    activeElement.closest(".MuiFormControl-root") ?? activeElement
  ).getBoundingClientRect()
  const view = scroller.getBoundingClientRect()
  const over = field.top - view.top
  const under = field.bottom - view.bottom
  // Both: a long text that already fills the sheet.
  if (over < 0 && under <= 0) scroller.scrollTop += over
  else if (under > 0 && over > 0) scroller.scrollTop += Math.min(under, over)
}

const sizeOf = ({ clientWidth, clientHeight }: HTMLElement) =>
  `${clientWidth} ${clientHeight}`

/**
 * Only the body of a sheet scrolls, unless that would leave it less than a field:
 * a small phone, large text and a keyboard. Then the whole sheet scrolls. The
 * field with the focus stays in view when what scrolls changes its size.
 */
export const useSheetScroll = (parts: string) => {
  const [body, setBody] = useState<HTMLElement | null>(null)
  const [isWhole, setIsWhole] = useState(false)

  useLayoutEffect(() => {
    const sheet = body?.parentElement
    if (!sheet || typeof ResizeObserver === "undefined") return
    let size = ""
    const measure = () => {
      const whole = isTooLow(body, sheet)
      setIsWhole(whole)
      const scroller = whole ? sheet : body
      if (size && sizeOf(scroller) !== size) showFocusedField(body, scroller)
      size = sizeOf(scroller)
    }
    measure()
    const observer = new ResizeObserver(measure)
    for (const element of [sheet, ...sheet.children]) observer.observe(element)
    return () => observer.disconnect()
  }, [body, parts])

  // What scrolls is another element from now on.
  useEffect(() => {
    if (body) showFocusedField(body, isWhole ? body.parentElement! : body)
  }, [body, isWhole])

  return { bodyRef: setBody, isWhole }
}
