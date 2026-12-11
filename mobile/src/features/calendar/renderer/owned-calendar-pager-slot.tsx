import { createContext, type ReactNode } from "react"
import { PixelRatio, StyleSheet } from "react-native"
import Animated, {
  type SharedValue,
  useAnimatedStyle,
  useSharedValue,
} from "react-native-reanimated"

import { HOURS_COLUMN_WIDTH, type PageIndex } from "@/features/calendar/data"

const PIXEL_RATIO = PixelRatio.get()

/**
 * The pager's slots reach the viewport through context, provided above every
 * gesture detector: a slot change (`onTarget`, a settle) re-renders only the
 * outlet, and RNGH never reconfigures the pan, pinch or scroll recognizers
 * mid-touch.
 */
export const PagerSlotsContext = createContext<ReactNode>(null)

/** The horizontal pager's page width: the viewport beside the hour gutter, on device pixels. */
export function pagerPageWidth(viewportWidth: number): number {
  return Math.max(
    Math.round((viewportWidth - HOURS_COLUMN_WIDTH) * PIXEL_RATIO) /
      PIXEL_RATIO,
    0,
  )
}

/** Everything a page slot needs to place itself against the live page position. */
export type PagerSlotSource = {
  livePage: SharedValue<number>
  activeGeneration: SharedValue<number>
  generation: number
  origin: PageIndex
  /** The page width for layout props (`width`). */
  pageWidth: number
  /**
   * The same width for the UI thread: the slot's mapper reads it, so a resize
   * moves the slot without re-creating its animated style. The pager always
   * provides it; a static source (a header fixture) falls back to `pageWidth`.
   */
  pageWidthShared?: SharedValue<number>
}

/**
 * A slot's horizontal place: `(index − livePage) · pageWidth`. Pages and the
 * header read the same shared value, so they move in lockstep, and nothing is
 * ever re-based: mounting or unmounting a slot moves no other slot. Until the
 * UI thread adopts a new generation, its slots rest at the generation's origin.
 */
export function usePagerSlotStyle(source: PagerSlotSource, index: PageIndex) {
  const { livePage, activeGeneration, generation, origin, pageWidthShared } =
    source
  const staticWidth = useSharedValue(source.pageWidth)
  const width = pageWidthShared ?? staticWidth
  return useAnimatedStyle(() => {
    const live = activeGeneration.get() === generation ? livePage.get() : origin
    return { transform: [{ translateX: (index - live) * width.get() }] }
  })
}

/** One recycled pager slot: a page-wide box translated to `(index − livePage) · pageWidth`. */
export function PagerSlot({
  source,
  index,
  children,
}: {
  source: PagerSlotSource
  index: PageIndex
  children: ReactNode
}) {
  const style = usePagerSlotStyle(source, index)
  return (
    <Animated.View
      collapsable={false}
      pointerEvents="box-none"
      style={[styles.slot, { width: source.pageWidth }, style]}
    >
      {children}
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  slot: { position: "absolute", top: 0, bottom: 0, left: 0 },
})
