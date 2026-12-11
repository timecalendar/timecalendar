import { PixelRatio, StyleSheet } from "react-native"
import {
  type SharedValue,
  useAnimatedProps,
  useAnimatedStyle,
} from "react-native-reanimated"

import {
  FULL_DAY_END_MINUTE,
  FULL_DAY_START_MINUTE,
  gridContentHeight,
  MAX_PIXELS_PER_HOUR,
  minutePositionTop,
} from "@/features/calendar/data"

// A scalar, so worklets capture a number rather than the `StyleSheet` module.
const HAIRLINE_WIDTH = StyleSheet.hairlineWidth

export function dayRowHeight(pixelsPerHour: number) {
  "worklet"
  return (
    gridContentHeight(
      FULL_DAY_START_MINUTE,
      FULL_DAY_END_MINUTE,
      pixelsPerHour,
    ) + HAIRLINE_WIDTH
  )
}

/** Pages are laid out once at the tallest zoom; the day row clips them to the live scale. */
export const PAGE_CONTENT_HEIGHT = dayRowHeight(MAX_PIXELS_PER_HOUR)

const PIXEL_RATIO = PixelRatio.get()

// Visible coordinates never rebase when React acknowledges a zoom. Layout and
// UI-thread transforms can reach native views in different frames.
export function useMinutePositionStyle(
  minute: number,
  pixelsPerHour: SharedValue<number>,
  offset = 0,
) {
  return useAnimatedStyle(() => ({
    transform: [
      {
        translateY: minutePositionTop(
          minute,
          pixelsPerHour.get(),
          PIXEL_RATIO,
          offset,
        ),
      },
    ],
  }))
}

/** A scroll view's `scrollEnabled`, locked while a pinch holds it. */
export function useScrollLockProps(scrollLocked: SharedValue<boolean>) {
  return useAnimatedProps(() => ({ scrollEnabled: !scrollLocked.get() }))
}

export type ScrollLockProps = ReturnType<typeof useScrollLockProps>

/** The gap a trailing tile leaves before the next day's column rule. */
export const TILE_TRAILING_GAP = 2

export function horizontalRectangleStyle(rectangle: {
  left: number
  right: number
}) {
  return {
    left: `${rectangle.left * 100}%` as const,
    right:
      rectangle.right === 1
        ? TILE_TRAILING_GAP
        : (`${(1 - rectangle.right) * 100}%` as const),
  }
}
