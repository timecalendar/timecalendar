import type { ReactNode } from "react"
import { PixelRatio, StyleSheet } from "react-native"
import Animated, {
  type SharedValue,
  useAnimatedStyle,
} from "react-native-reanimated"

import { HOURS_COLUMN_WIDTH, type PageIndex } from "@/features/calendar/data"

const PIXEL_RATIO = PixelRatio.get()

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
  pageWidth: number
}

/**
 * A slot's horizontal place: `(index − livePage) · pageWidth`. Pages and the
 * header read the same shared value, so they move in lockstep, and nothing is
 * ever re-based: mounting or unmounting a slot moves no other slot. Until the
 * UI thread adopts a new generation, its slots rest at the generation's origin.
 */
export function usePagerSlotStyle(source: PagerSlotSource, index: PageIndex) {
  const { livePage, activeGeneration, generation, origin, pageWidth } = source
  return useAnimatedStyle(() => {
    const live = activeGeneration.get() === generation ? livePage.get() : origin
    return { transform: [{ translateX: (index - live) * pageWidth }] }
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
