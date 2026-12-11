import {
  GlassView,
  type GlassViewProps,
  isLiquidGlassAvailable,
} from "expo-glass-effect"
import { useSyncExternalStore } from "react"
import { AccessibilityInfo, Platform, StyleSheet, View } from "react-native"

import { useResolvedScheme } from "@/components/chrome/compose-host"
import { Elevation, useTheme } from "@/theme"

// The single import site for `expo-glass-effect` (alpha, iOS-26-only Liquid
// Glass). The lint boundary forbids importing it outside src/components/chrome/.
//
// This wrapper centralizes the degradation decision in ONE place, mirroring the
// prose baseline under the Architecture Book's Minimum OS floors:
//   iOS 26+, Reduce Transparency off  → Liquid Glass (GlassView)
//   iOS 16.4–25, Android, web, Jest,
//   or Reduce Transparency on         → an opaque raised surface (the grouped
//                                       card fill, a hairline and the raised
//                                       shadow) rendering the same children
// The fallback is never an unstyled View: content placed on glass (a floating
// banner, a toolbar pill) must still read as a surface above the page.
// Consumers request a glass surface without branching on platform or OS
// version; `isLiquidGlassAvailable()` is itself alpha, so it lives here too.

let reduceTransparencyValue = false
let reduceTransparencyGeneration = 0
let reduceTransparencySubscription: { remove(): void } | undefined
const reduceTransparencyListeners = new Set<() => void>()

function publishReduceTransparency(next: boolean): void {
  if (reduceTransparencyValue === next) return
  reduceTransparencyValue = next
  for (const listener of reduceTransparencyListeners) listener()
}

function subscribeReduceTransparency(listener: () => void): () => void {
  const first = reduceTransparencyListeners.size === 0
  reduceTransparencyListeners.add(listener)
  if (first) {
    const generation = ++reduceTransparencyGeneration
    let changed = false
    AccessibilityInfo.isReduceTransparencyEnabled()
      .then((enabled) => {
        if (generation === reduceTransparencyGeneration && !changed) {
          publishReduceTransparency(enabled)
        }
      })
      .catch(() => undefined)
    reduceTransparencySubscription = AccessibilityInfo.addEventListener(
      "reduceTransparencyChanged",
      (enabled) => {
        changed = true
        if (generation === reduceTransparencyGeneration) {
          publishReduceTransparency(enabled)
        }
      },
    )
  }
  return () => {
    reduceTransparencyListeners.delete(listener)
    if (reduceTransparencyListeners.size === 0) {
      reduceTransparencyGeneration += 1
      reduceTransparencySubscription?.remove()
      reduceTransparencySubscription = undefined
      reduceTransparencyValue = false
    }
  }
}

const subscribeNoop = () => () => {}
const getReduceTransparencySnapshot = () => reduceTransparencyValue
const getFalseSnapshot = () => false

export function useReduceTransparency(): boolean {
  const isIos = Platform.OS === "ios"
  return useSyncExternalStore(
    isIos ? subscribeReduceTransparency : subscribeNoop,
    isIos ? getReduceTransparencySnapshot : getFalseSnapshot,
    getFalseSnapshot,
  )
}

export function useGlassAvailable(): boolean {
  const reduceTransparency = useReduceTransparency()
  return isLiquidGlassAvailable() && !reduceTransparency
}

export function GlassSurface(props: GlassViewProps) {
  const theme = useTheme()
  const scheme = useResolvedScheme()
  const glass = useGlassAvailable()
  if (glass) {
    return <GlassView {...props} />
  }

  // Drop the glass-only props (ignoreRestSiblings keeps these unused names
  // clean); everything else (style, children, …) rides the opaque surface.
  const {
    glassEffectStyle,
    tintColor,
    isInteractive,
    colorScheme,
    style,
    ...rest
  } = props

  return (
    <View
      {...rest}
      style={[
        {
          backgroundColor: theme.surfaceGrouped,
          borderColor: theme.separator,
          borderWidth: StyleSheet.hairlineWidth,
          boxShadow: Elevation.raised[scheme],
        },
        style,
      ]}
    />
  )
}
