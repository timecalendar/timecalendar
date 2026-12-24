import { useCallback, useState } from "react"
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
  type ResponsiveLane,
} from "@/theme"

export type AdaptiveLayout = {
  laneStyle: ViewStyle
  onLayout: (event: LayoutChangeEvent) => void
}

export function useAdaptiveLayout(lane: ResponsiveLane): AdaptiveLayout {
  // Not the width: a page starts compact, and measuring it on a phone would draw it a
  // second time, the same.
  const [isTablet, setIsTablet] = useState(false)
  const onLayout = (event: LayoutChangeEvent) => {
    const nextWidth = event.nativeEvent.layout.width
    if (Number.isFinite(nextWidth) && nextWidth > 0) {
      setIsTablet(nextWidth >= ResponsiveBreakpoints.tablet)
    }
  }
  const { gutter, maxContentWidth } = resolveResponsiveLayout(
    isTablet ? ResponsiveBreakpoints.tablet : 0,
    lane,
  )
  const laneStyle: ViewStyle =
    maxContentWidth === null
      ? styles.fullBleed
      : {
          alignSelf: "center",
          width: "100%",
          maxWidth: maxContentWidth + 2 * gutter,
          paddingHorizontal: gutter,
        }

  return { laneStyle, onLayout }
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
  const { laneStyle, onLayout } = useAdaptiveLayout(lane)
  const handleLayout = useCallback(
    (event: LayoutChangeEvent) => {
      onLayout(event)
      callerOnLayout?.(event)
    },
    [callerOnLayout, onLayout],
  )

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
