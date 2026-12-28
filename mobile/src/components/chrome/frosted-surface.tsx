import { BlurView } from "expo-blur"
import { type ReactNode, type RefObject, useEffect, useState } from "react"
import {
  PixelRatio,
  Platform,
  StyleSheet,
  View,
  type ViewInstance,
} from "react-native"

import { useResolvedScheme } from "@/components/chrome/compose-host"
import { Elevation, useTheme } from "@/theme"

// expo-blur is imported only in src/components/chrome/ (the lint boundary).

// The native blur needs Android 12. Below it the surface is opaque: a
// see-through fill with no blur would let the page run through the labels.
const BLUR_MIN_API = 31

// expo-blur's radius in pixels is `intensity / blurReductionFactor * 4`. The
// intensity also sets how strong its tint is, so it stays fixed and the factor
// gives the same radius in dp on every screen density.
const INTENSITY = 50
const BLUR_RADIUS = 24
const REDUCTION_FACTOR = (INTENSITY * 4) / (BLUR_RADIUS * PixelRatio.get())

/**
 * expo-blur reads its target after its first commit, and setting the target
 * rebuilds the native blur without its radius. Turning the blur on in a later
 * commit applies the target, the tint and the radius together.
 */
function useIsBlurReady(): boolean {
  const [ready, setReady] = useState(false)
  useEffect(() => {
    const frame = requestAnimationFrame(() => setReady(true))
    return () => cancelAnimationFrame(frame)
  }, [])
  return ready
}

/** An Android pill that shows the page behind it through frosted glass. */
export function FrostedSurface({
  blurTarget,
  width,
  height,
  children,
}: {
  /** The `BlurTargetView` around the page behind the surface. */
  blurTarget: RefObject<ViewInstance | null>
  width: number
  height: number
  children: ReactNode
}) {
  const theme = useTheme()
  const scheme = useResolvedScheme()
  const ready = useIsBlurReady()
  const canBlur = Number(Platform.Version) >= BLUR_MIN_API
  const round = { borderRadius: height / 2 }
  return (
    <View
      style={[{ width, height, boxShadow: Elevation.floating[scheme] }, round]}
    >
      <View style={[StyleSheet.absoluteFill, styles.clip, round]}>
        {canBlur ? (
          <BlurView
            blurTarget={blurTarget}
            blurMethod={ready ? "dimezisBlurViewSdk31Plus" : "none"}
            intensity={INTENSITY}
            blurReductionFactor={REDUCTION_FACTOR}
            tint={scheme === "dark" ? "systemUltraThinMaterialDark" : "default"}
            style={StyleSheet.absoluteFill}
          />
        ) : null}
        <View
          testID="frosted-surface-fill"
          style={[
            StyleSheet.absoluteFill,
            {
              backgroundColor: canBlur ? theme.tabBarFrost : theme.surfaceSheet,
            },
          ]}
        />
      </View>
      {children}
      <View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          styles.rim,
          round,
          { borderColor: theme.tabBarRim },
        ]}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  clip: { overflow: "hidden" },
  rim: { borderWidth: StyleSheet.hairlineWidth * 2 },
})
