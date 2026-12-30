import type { QueryClient } from "@tanstack/react-query"
import {
  downloadKey,
  downloadQuery,
  useDownload,
  useNeededDownload,
} from "../../data/queries/download"
import type { TimedCalendarGridProps } from "./TimedCalendarGrid"

// FullCalendar loads for a computer only: a phone never downloads it.
export const GRID_MODULE = {
  name: "timed-grid",
  load: () => import("./TimedCalendarGrid"),
}

/** Matches MUI's `md` breakpoint (`useIsMobile` is `< 900px`). */
const DESKTOP_MEDIA_QUERY = "(min-width: 900px)"

/** What to reset to download it again. */
export const GRID_KEY = downloadKey(GRID_MODULE)

/**
 * Starts downloading FullCalendar immediately on desktop so the chunk fetches
 * in parallel with IndexedDB opening instead of waiting behind `openWorkspace`.
 */
export function preloadGridForDesktop(queryClient: QueryClient) {
  if (
    typeof window === "undefined" ||
    typeof window.matchMedia !== "function" ||
    !window.matchMedia(DESKTOP_MEDIA_QUERY).matches
  )
    return
  void queryClient.prefetchQuery(downloadQuery(GRID_MODULE))
}

export function DownloadedGrid(props: TimedCalendarGridProps) {
  const grid = useNeededDownload(GRID_MODULE)
  return <grid.TimedCalendarGrid {...props} />
}

/**
 * Downloads the grid right away on desktop so the first timetable paints
 * without waiting for an idle callback.
 */
export function useGridAhead(isComputer: boolean) {
  useDownload({ ...GRID_MODULE, isNeeded: isComputer })
}
