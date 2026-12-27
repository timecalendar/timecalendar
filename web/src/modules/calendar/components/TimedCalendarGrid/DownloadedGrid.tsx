import { useEffect, useState } from "react"
import {
  downloadKey,
  useDownload,
  useNeededDownload,
} from "../../data/queries/download"
import type { TimedCalendarGridProps } from "./TimedCalendarGrid"

// FullCalendar loads for a computer only: a phone never downloads it.
const GRID = {
  name: "timed-grid",
  load: () => import("./TimedCalendarGrid"),
}

/** What to reset to download it again. */
export const GRID_KEY = downloadKey(GRID)

export function DownloadedGrid(props: TimedCalendarGridProps) {
  const grid = useNeededDownload(GRID)
  return <grid.TimedCalendarGrid {...props} />
}

/**
 * Downloads the grid before it shows, once the page has nothing else to do: the first event
 * may be added without a network.
 */
export function useGridAhead(isComputer: boolean) {
  const [isIdle, setIdle] = useState(false)
  useEffect(() => {
    // Safari has no `requestIdleCallback`.
    if (typeof window.requestIdleCallback !== "function") {
      const timer = setTimeout(() => setIdle(true), 1000)
      return () => clearTimeout(timer)
    }
    const id = window.requestIdleCallback(() => setIdle(true))
    return () => window.cancelIdleCallback(id)
  }, [])
  useDownload({ ...GRID, isNeeded: isComputer && isIdle })
}
