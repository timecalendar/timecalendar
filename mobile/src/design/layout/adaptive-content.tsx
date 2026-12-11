import { useState } from "react"
import {
  type LayoutChangeEvent,
  type StyleProp,
  StyleSheet,
  View,
  type ViewProps,
  type ViewStyle,
} from "react-native"

import {
  resolveResponsiveLayout,
  ResponsiveBreakpoints,
  ResponsiveContentWidths,
  type ResponsiveLane,
  type ResponsiveLayoutMetrics,
  type ResponsiveSizeClass,
  Spacing,
} from "@/theme"

export type AdaptiveLayout = {
  metrics: ResponsiveLayoutMetrics
  laneStyle: ViewStyle
  onLayout: (event: LayoutChangeEvent) => void
}

export type AdaptiveLane = {
  laneStyle: ViewStyle
  onLayout: (event: LayoutChangeEvent) => void
}

function laneStyleFor(
  lane: ResponsiveLane,
  sizeClass: ResponsiveSizeClass,
): ViewStyle {
  if (lane === "fullBleed") return styles.fullBleed
  const gutter = sizeClass === "tablet" ? Spacing.six : Spacing.four
  return {
    alignSelf: "center",
    width: "100%",
    maxWidth: ResponsiveContentWidths[lane] + 2 * gutter,
    paddingHorizontal: gutter,
  }
}

/**
 * Tracks only the responsive breakpoint (`compact` vs `tablet`) needed for
 * `laneStyle`, avoiding the guaranteed post-mount double render on phones
 * (`width < 600`) that tracking raw `ownerWidth` causes on every screen.
 */
export function useAdaptiveLane(lane: ResponsiveLane): AdaptiveLane {
  const [sizeClass, setSizeClass] = useState<ResponsiveSizeClass>("compact")
  const onLayout = (event: LayoutChangeEvent) => {
    if (lane === "fullBleed") return
    const nextWidth = event.nativeEvent.layout.width
    if (!Number.isFinite(nextWidth) || nextWidth <= 0) return
    const nextClass: ResponsiveSizeClass =
      nextWidth >= ResponsiveBreakpoints.tablet ? "tablet" : "compact"
    setSizeClass((current) => (current === nextClass ? current : nextClass))
  }
  return { laneStyle: laneStyleFor(lane, sizeClass), onLayout }
}

export function useAdaptiveLayout(lane: ResponsiveLane): AdaptiveLayout {
  const [ownerWidth, setOwnerWidth] = useState(0)
  const metrics = resolveResponsiveLayout(ownerWidth, lane)
  const onLayout = (event: LayoutChangeEvent) => {
    const nextWidth = event.nativeEvent.layout.width
    if (Number.isFinite(nextWidth) && nextWidth > 0) {
      setOwnerWidth((current) => (current === nextWidth ? current : nextWidth))
    }
  }
  const laneStyle =
    metrics.maxContentWidth === null
      ? styles.fullBleed
      : {
          alignSelf: "center" as const,
          width: "100%" as const,
          maxWidth: metrics.maxContentWidth + 2 * metrics.gutter,
          paddingHorizontal: metrics.gutter,
        }

  return { metrics, laneStyle, onLayout }
}

export type AdaptiveContentProps = ViewProps & {
  lane: ResponsiveLane
  contentContainerStyle?: StyleProp<ViewStyle>
}

export function AdaptiveContent({
  lane,
  children,
  contentContainerStyle,
  onLayout: callerOnLayout,
  style,
  ...ownerProps
}: AdaptiveContentProps) {
  const { laneStyle, onLayout } = useAdaptiveLane(lane)
  const handleLayout = (event: LayoutChangeEvent) => {
    onLayout(event)
    callerOnLayout?.(event)
  }

  return (
    <View {...ownerProps} onLayout={handleLayout} style={[styles.owner, style]}>
      <View style={[laneStyle, contentContainerStyle]}>{children}</View>
    </View>
  )
}

const styles = StyleSheet.create({
  owner: {
    width: "100%",
  },
  fullBleed: {
    width: "100%",
  },
})
