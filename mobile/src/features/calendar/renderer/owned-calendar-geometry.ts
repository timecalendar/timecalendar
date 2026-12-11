import { PixelRatio, StyleSheet } from "react-native"
import {
  type SharedValue,
  useAnimatedProps,
  useAnimatedStyle,
} from "react-native-reanimated"

import {
  FULL_DAY_END_MINUTE,
  MAX_PIXELS_PER_HOUR,
  minutePositionTop,
} from "@/features/calendar/data"

// A scalar, so worklets capture a number rather than the `StyleSheet` module.
const HAIRLINE_WIDTH = StyleSheet.hairlineWidth

const PIXEL_RATIO = PixelRatio.get()

/**
 * The day row: down to the closing 24:00 line, snapped to the device pixel
 * exactly as that line is (see `GridLine`), plus the line's own hairline. An
 * unsnapped height clips the line at roughly half of all continuous scales.
 */
export function dayRowHeight(pixelsPerHour: number) {
  "worklet"
  return (
    minutePositionTop(FULL_DAY_END_MINUTE, pixelsPerHour, PIXEL_RATIO) +
    HAIRLINE_WIDTH
  )
}

/** Pages are laid out once at the tallest zoom; the day row clips them to the live scale. */
export const PAGE_CONTENT_HEIGHT = dayRowHeight(MAX_PIXELS_PER_HOUR)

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
