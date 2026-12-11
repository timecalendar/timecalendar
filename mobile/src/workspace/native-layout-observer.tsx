import { requireNativeView, requireOptionalNativeModule } from "expo"
import type { ComponentType } from "react"
import {
  Platform,
  type StyleProp,
  StyleSheet,
  type ViewProps,
  type ViewStyle,
} from "react-native"

import type { NativeLayoutMetrics } from "@/theme"

import { useWorkspaceActions } from "./store"

const MODULE_NAME = "TimeCalendarLayoutMetrics"
const IOS_VIEW_NAME = "LayoutMetrics"
const ANDROID_VIEW_NAME = "FoldPosture"

type NativeMetricsChangeEvent = {
  readonly nativeEvent: NativeLayoutMetrics
}

type AndroidHingeChangeEvent = {
  readonly nativeEvent: {
    readonly x?: number | undefined
    readonly width?: number | undefined
  }
}

type LayoutMetricsViewProps = {
  readonly pointerEvents?: ViewProps["pointerEvents"]
  readonly style?: StyleProp<ViewStyle>
  readonly testID?: string
  readonly onMetricsChange: (event: NativeMetricsChangeEvent) => void
}

type FoldPostureViewProps = {
  readonly pointerEvents?: ViewProps["pointerEvents"]
  readonly style?: StyleProp<ViewStyle>
  readonly testID?: string
  readonly onHingeChange: (event: AndroidHingeChangeEvent) => void
}

function hasNativeModule(): boolean {
  try {
    return requireOptionalNativeModule(MODULE_NAME) != null
  } catch {
    return false
  }
}

function resolveNativeView<P extends object>(
  viewName: string,
): ComponentType<P> | null {
  if (!hasNativeModule()) return null
  try {
    return requireNativeView<P>(MODULE_NAME, viewName)
  } catch {
    return null
  }
}

const NativeLayoutMetricsView =
  Platform.OS === "ios"
    ? resolveNativeView<LayoutMetricsViewProps>(IOS_VIEW_NAME)
    : null

const NativeFoldPostureView =
  Platform.OS === "android"
    ? resolveNativeView<FoldPostureViewProps>(ANDROID_VIEW_NAME)
    : null

/**
 * Invisible full-bounds native observer feeding iPhone Duo (iOS 27.1) and
 * Android foldable (Jetpack WindowManager) geometry into `WorkspaceProvider`.
 * Degrades cleanly to `null` when the native module is absent (unrebuilt dev
 * clients, Expo Go, Jest, web).
 */
export function NativeLayoutObserver() {
  const { setNativeMetrics, setAndroidHinge } = useWorkspaceActions()

  if (Platform.OS === "ios" && NativeLayoutMetricsView !== null) {
    return (
      <NativeLayoutMetricsView
        testID="native-layout-metrics-observer"
        pointerEvents="none"
        style={StyleSheet.absoluteFill}
        onMetricsChange={({ nativeEvent }) => {
          setNativeMetrics(nativeEvent)
        }}
      />
    )
  }

  if (Platform.OS === "android" && NativeFoldPostureView !== null) {
    return (
      <NativeFoldPostureView
        testID="native-fold-posture-observer"
        pointerEvents="none"
        style={StyleSheet.absoluteFill}
        onHingeChange={({ nativeEvent }) => {
          if (
            nativeEvent != null &&
            typeof nativeEvent.x === "number" &&
            Number.isFinite(nativeEvent.x) &&
            nativeEvent.x > 0 &&
            typeof nativeEvent.width === "number" &&
            Number.isFinite(nativeEvent.width)
          ) {
            setAndroidHinge({ x: nativeEvent.x, width: nativeEvent.width })
            return
          }
          setAndroidHinge(null)
        }}
      />
    )
  }

  return null
}
