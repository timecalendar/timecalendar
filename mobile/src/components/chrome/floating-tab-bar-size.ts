import { Spacing } from "@/theme"

export const FLOATING_TAB_BAR_HEIGHT = 64
export const FLOATING_TAB_BAR_PADDING = Spacing.one

const EDGE = Spacing.three
// Wide enough for three thumbs, narrow enough to read as an object of its own.
const MAX_LANE = 420
const SIDE_ROOM = 74
/** The least a tab needs for its longest label at the largest text size. */
const MIN_CELL = 84

export function floatingTabBarWidth(windowWidth: number, tabs: number): number {
  const lane = Math.min(windowWidth - EDGE * 2, MAX_LANE)
  return Math.max(
    lane - SIDE_ROOM,
    Math.min(lane, tabs * MIN_CELL + FLOATING_TAB_BAR_PADDING * 2),
  )
}
