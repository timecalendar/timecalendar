import { useCallback, useState } from "react"

const NO_EDGE = { above: false, below: false }

/**
 * Tells if a sheet has more to show above or below what is in sight. `ref` goes
 * on what scrolls, and follows its size and the size of its parts.
 */
export function useScrollEdges() {
  const [edges, setEdges] = useState(NO_EDGE)

  const ref = useCallback((sheet: HTMLElement | null) => {
    if (!sheet) return
    const measure = () => {
      const above = sheet.scrollTop > 0
      // One pixel of margin: a zoomed page scrolls by fractions.
      const below =
        sheet.scrollTop + sheet.clientHeight < sheet.scrollHeight - 1
      setEdges((edges) =>
        edges.above === above && edges.below === below
          ? edges
          : { above, below },
      )
    }
    sheet.addEventListener("scroll", measure, { passive: true })
    const sizes =
      typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure)
    for (const box of [sheet, ...sheet.children]) sizes?.observe(box)
    measure()
    return () => {
      sheet.removeEventListener("scroll", measure)
      sizes?.disconnect()
      setEdges(NO_EDGE)
    }
  }, [])

  return { ref, ...edges }
}
