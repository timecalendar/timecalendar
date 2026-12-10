import {
  GlassView,
  type GlassViewProps,
  isLiquidGlassAvailable,
} from "expo-glass-effect"
import { useEffect, useState } from "react"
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

export function useReduceTransparency(): boolean {
  const [reduced, setReduced] = useState(false)
  useEffect(() => {
    if (Platform.OS !== "ios") return undefined
    let mounted = true
    AccessibilityInfo.isReduceTransparencyEnabled()
      .then((enabled) => {
        if (mounted) setReduced(enabled)
      })
      .catch(() => undefined)
    const subscription = AccessibilityInfo.addEventListener(
      "reduceTransparencyChanged",
      setReduced,
    )
    return () => {
      mounted = false
      subscription?.remove()
    }
  }, [])
  return reduced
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
