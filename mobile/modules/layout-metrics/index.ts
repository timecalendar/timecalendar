import { requireNativeView, requireOptionalNativeModule } from "expo"
import type { ComponentType } from "react"
import type { StyleProp, ViewProps, ViewStyle } from "react-native"

export const LAYOUT_METRICS_MODULE_NAME = "TimeCalendarLayoutMetrics"
export const IOS_LAYOUT_METRICS_VIEW_NAME = "LayoutMetrics"
export const ANDROID_FOLD_POSTURE_VIEW_NAME = "FoldPosture"

export type LayoutMetricsReservedRegion = {
  readonly kind: "division" | "occlusion"
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

export type LayoutMetricsEventPayload = {
  readonly width: number
  readonly height: number
  readonly hasHinge?: boolean
  readonly horizontalSizeClass: "compact" | "regular"
  readonly verticalBarEdge: "none" | "left" | "right"
  readonly safeArea: {
    readonly top: number
    readonly bottom: number
    readonly left: number
    readonly right: number
  }
  readonly reservedRegions: readonly LayoutMetricsReservedRegion[]
  readonly bottomBarInset?: number
}

export type FoldPostureEventPayload = {
  readonly x?: number | undefined
  readonly width?: number | undefined
}

export type LayoutMetricsNativeViewProps = {
  readonly pointerEvents?: ViewProps["pointerEvents"]
  readonly style?: StyleProp<ViewStyle>
  readonly testID?: string
  readonly onMetricsChange: (event: {
    readonly nativeEvent: LayoutMetricsEventPayload
  }) => void
}

export type FoldPostureNativeViewProps = {
  readonly pointerEvents?: ViewProps["pointerEvents"]
  readonly style?: StyleProp<ViewStyle>
  readonly testID?: string
  readonly onHingeChange: (event: {
    readonly nativeEvent: FoldPostureEventPayload
  }) => void
}

export function hasLayoutMetricsNativeModule(): boolean {
  try {
    return requireOptionalNativeModule(LAYOUT_METRICS_MODULE_NAME) != null
  } catch {
    return false
  }
}

export function getLayoutMetricsView(): ComponentType<LayoutMetricsNativeViewProps> | null {
  if (!hasLayoutMetricsNativeModule()) return null
  try {
    return requireNativeView<LayoutMetricsNativeViewProps>(
      LAYOUT_METRICS_MODULE_NAME,
      IOS_LAYOUT_METRICS_VIEW_NAME,
    )
  } catch {
    return null
  }
}

export function getFoldPostureView(): ComponentType<FoldPostureNativeViewProps> | null {
  if (!hasLayoutMetricsNativeModule()) return null
  try {
    return requireNativeView<FoldPostureNativeViewProps>(
      LAYOUT_METRICS_MODULE_NAME,
      ANDROID_FOLD_POSTURE_VIEW_NAME,
    )
  } catch {
    return null
  }
}
