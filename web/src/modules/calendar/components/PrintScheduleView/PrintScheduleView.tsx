import { useEffect, useState } from "react"
import { flushSync } from "react-dom"
import {
  PrintScheduleViewUI,
  type PrintScheduleViewUIProps,
} from "./PrintScheduleViewUI"

const isPrintMedia = () =>
  typeof window !== "undefined" &&
  typeof window.matchMedia === "function" &&
  window.matchMedia("print").matches

/**
 * Mounts the print schedule DOM only while printing (`beforeprint`,
 * `matchMedia("print")`, or `window.print()`), keeping thousands of hidden
 * print nodes out of the interactive page's DOM.
 */
export function PrintScheduleView(props: PrintScheduleViewUIProps) {
  const [printing, setPrinting] = useState(isPrintMedia)

  useEffect(() => {
    const onBeforePrint = () => {
      flushSync(() => setPrinting(true))
    }
    const onAfterPrint = () => {
      setPrinting(false)
    }
    window.addEventListener("beforeprint", onBeforePrint)
    window.addEventListener("afterprint", onAfterPrint)

    const mql =
      typeof window.matchMedia === "function"
        ? window.matchMedia("print")
        : null
    const onMediaChange = (event: MediaQueryListEvent) => {
      flushSync(() => setPrinting(event.matches))
    }
    mql?.addEventListener("change", onMediaChange)

    return () => {
      window.removeEventListener("beforeprint", onBeforePrint)
      window.removeEventListener("afterprint", onAfterPrint)
      mql?.removeEventListener("change", onMediaChange)
    }
  }, [])

  if (!printing) return null
  return <PrintScheduleViewUI {...props} />
}
