import { useEffect, useState, type RefObject } from "react"

/**
 * Whether the grid engine knows its own sizes. It takes them from a
 * ResizeObserver only, and places the classes with guessed ones until then: each
 * class is beside another hour than its own, for a quarter of a second or more
 * on a busy computer. An observer is told after those created before it, so once
 * this one is, the engine has its sizes.
 */
export function useIsMeasured(ref: RefObject<HTMLElement | null>) {
  const [isMeasured, setIsMeasured] = useState(
    () => typeof ResizeObserver === "undefined",
  )
  useEffect(() => {
    if (isMeasured || !ref.current) return
    const observer = new ResizeObserver(() => setIsMeasured(true))
    observer.observe(ref.current)
    return () => observer.disconnect()
  }, [isMeasured, ref])
  return isMeasured
}
