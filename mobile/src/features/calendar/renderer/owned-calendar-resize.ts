import type { CalendarTimelineMode } from "@/features/calendar/data"
import {
  clockHourAtFocalPoint,
  focalPreservingRawOffset,
  fullDayContentHeight,
  resolvePixelsPerHour,
  usableViewportCenterY,
} from "@/features/calendar/data"

export type TimedViewportGeometry = {
  width: number
  height: number
  topInset: number
  bottomInset: number
}

export type CalendarResizeSnapshot = {
  dateIdentity: string
  mode: CalendarTimelineMode
  geometryRevision: number
  geometry: TimedViewportGeometry
  pixelsPerHour: number
  rawOffset: number
  clockAnchor: number
}

export type CalendarResizePresentation = Pick<
  CalendarResizeSnapshot,
  "dateIdentity" | "mode" | "pixelsPerHour" | "rawOffset"
> & {
  /**
   * Scrollable space below 24:00 (Android's FAB clearance). The re-anchored
   * offset is clamped to the same end the native content has.
   */
  contentBottomClearance?: number
}

/**
 * Viewport measurements closer than this are the same geometry: Android
 * rounds layout to physical pixels, so the scroll event and the layout pass
 * can disagree by a fraction of a point without anything having resized.
 */
export const GEOMETRY_EPSILON = 0.5

const near = (left: number, right: number): boolean =>
  Math.abs(left - right) <= GEOMETRY_EPSILON

const finiteNonNegative = (value: number): number =>
  Number.isFinite(value) ? Math.max(value, 0) : 0

export function normalizeTimedViewportGeometry(
  geometry: TimedViewportGeometry,
): TimedViewportGeometry {
  const width = finiteNonNegative(geometry.width)
  const height = finiteNonNegative(geometry.height)
  const topInset = Math.min(finiteNonNegative(geometry.topInset), height)
  const bottomInset = Math.min(
    finiteNonNegative(geometry.bottomInset),
    height - topInset,
  )
  return { width, height, topInset, bottomInset }
}

/** The same viewport frame; the automatic insets may still differ. */
export const sameViewportSize = (
  left: TimedViewportGeometry,
  right: TimedViewportGeometry,
): boolean => near(left.width, right.width) && near(left.height, right.height)

const sameGeometry = (
  left: TimedViewportGeometry,
  right: TimedViewportGeometry,
): boolean =>
  sameViewportSize(left, right) &&
  near(left.topInset, right.topInset) &&
  near(left.bottomInset, right.bottomInset)

export function replaceCalendarViewportGeometry(
  previous: CalendarResizeSnapshot | null,
  nextGeometryInput: TimedViewportGeometry,
  { contentBottomClearance = 0, ...presentation }: CalendarResizePresentation,
): CalendarResizeSnapshot {
  const geometry = normalizeTimedViewportGeometry(nextGeometryInput)
  if (previous && sameGeometry(previous.geometry, geometry)) return previous

  const pixelsPerHour = resolvePixelsPerHour(presentation.pixelsPerHour)
  const oldGeometry = previous?.geometry ?? geometry
  const oldCenter = usableViewportCenterY(
    oldGeometry.height,
    oldGeometry.topInset,
    oldGeometry.bottomInset,
  )
  const nextCenter = usableViewportCenterY(
    geometry.height,
    geometry.topInset,
    geometry.bottomInset,
  )
  const clockAnchor = clockHourAtFocalPoint(
    presentation.rawOffset,
    oldCenter,
    pixelsPerHour,
  )
  const rawOffset = focalPreservingRawOffset({
    rawOffset: presentation.rawOffset,
    focalY: oldCenter,
    nextFocalY: nextCenter,
    oldPixelsPerHour: pixelsPerHour,
    newPixelsPerHour: pixelsPerHour,
    geometry: {
      contentHeight:
        fullDayContentHeight(pixelsPerHour) + contentBottomClearance,
      viewportHeight: geometry.height,
      topInset: geometry.topInset,
      bottomInset: geometry.bottomInset,
    },
  })

  return {
    ...presentation,
    pixelsPerHour,
    rawOffset,
    clockAnchor,
    geometry,
    geometryRevision: (previous?.geometryRevision ?? 0) + 1,
  }
}
