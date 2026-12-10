import { useContext } from "react"
import { Platform, type StyleProp, StyleSheet, View } from "react-native"
import Animated, { FadeInDown, ReduceMotion } from "react-native-reanimated"
import { SafeAreaInsetsContext } from "react-native-safe-area-context"

import { GlassSurface } from "@/components/chrome"
import { Button, type ButtonLayoutStyle } from "@/design/button/button"
import { ThemedText } from "@/design/text/themed-text"
import { useErrorAnnouncement } from "@/hooks/use-error-announcement"
import { MinTouchTarget, Motion, Radii, Spacing } from "@/theme"

export type UndoBannerProps = {
  message: string
  // The undo (or retry) the banner offers; omitted for a plain notice.
  action?: { label: string; onPress: () => void } | undefined
  tone?: "default" | "danger"
  // `floating` pins the banner above the bottom safe area over the page;
  // `inline` lays it out in the flow (a screen with its own bottom bar).
  placement?: "floating" | "inline"
  testID: string
  style?: StyleProp<ButtonLayoutStyle>
}

// A transient confirmation with an undo, on a glass surface (Liquid Glass on
// iOS 26, the opaque raised surface elsewhere or under Reduce Transparency).
// It is spoken on arrival — VoiceOver by announcement, TalkBack by a polite
// live region — and fades in from below unless the OS asks for reduced motion.
export function UndoBanner({
  message,
  action,
  tone = "default",
  placement = "floating",
  testID,
  style,
}: UndoBannerProps) {
  // Read without throwing: a banner outside a SafeAreaProvider (a gallery
  // story, a test) floats above a zero inset.
  const bottomInset = useContext(SafeAreaInsetsContext)?.bottom ?? 0
  useErrorAnnouncement(message)
  const floating = placement === "floating"
  return (
    <Animated.View
      testID={testID}
      entering={FadeInDown.duration(Motion.base).reduceMotion(
        ReduceMotion.System,
      )}
      pointerEvents="box-none"
      style={[
        floating ? styles.floating : null,
        floating ? { bottom: bottomInset + Spacing.three } : null,
        style,
      ]}
    >
      <GlassSurface isInteractive style={styles.surface}>
        <View style={styles.content}>
          <ThemedText
            type="callout"
            tone={tone === "danger" ? "destructive" : "primary"}
            accessibilityRole={tone === "danger" ? "alert" : "text"}
            accessibilityLiveRegion={
              Platform.OS === "android" ? "polite" : undefined
            }
            style={styles.message}
            testID={`${testID}-message`}
          >
            {message}
          </ThemedText>
          {action ? (
            <Button
              variant="text"
              size="small"
              label={action.label}
              onPress={action.onPress}
              testID={`${testID}-action`}
            />
          ) : null}
        </View>
      </GlassSurface>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  floating: {
    position: "absolute",
    start: Spacing.three,
    end: Spacing.three,
  },
  surface: { borderRadius: Radii.large, borderCurve: "continuous" },
  content: {
    minHeight: MinTouchTarget,
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.twoHalf,
    paddingStart: Spacing.three,
    paddingEnd: Spacing.two,
    paddingVertical: Spacing.one,
  },
  message: { flex: 1 },
})
