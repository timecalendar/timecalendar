import type { ReactNode } from "react"
import { Platform, StyleSheet, View } from "react-native"
import { SafeAreaView as ScreenSafeAreaView } from "react-native-screens/experimental"

import { useBottomSystemInset } from "@/components/chrome/compose-host"
import { Layout, Spacing } from "@/theme"

// The single import site for `react-native-screens/experimental` (its symbols
// "might be subject to breaking changes without notice"). The lint boundary
// forbids importing it outside src/components/chrome/.
//
// A lane laid over a tab page for content that floats just above the tab bar
// (a coach card, a prompt). It fills its parent without taking a touch
// (`box-none`), so every tap, scroll, pinch and swipe on the page under it
// still lands; only its children are hit-testable. It never joins the page's
// flow, so showing or hiding what it holds moves nothing on the page.
//
// iOS: the page runs under the translucent tab bar (scroll views inset
// themselves natively), so the lane pads by the screen's own safe area — the
// floating iOS 26 tab bar and the home indicator included — read natively by
// react-native-screens' SafeAreaView rather than a hard-coded bar height.
// Android: the page runs under the floating tab bar, which counts as its
// bottom safe area; the lane lifts its content over the page's FloatingAction when asked
// (the same clearance NativeList reserves), so the two never overlap.
export function TabBarOverlay({
  children,
  reservesFloatingAction = false,
  testID,
}: {
  children: ReactNode
  /** Lift above the page's FloatingAction (Android only: iOS adds in the header). */
  reservesFloatingAction?: boolean
  testID?: string
}) {
  const bottomInset = useBottomSystemInset()
  if (Platform.OS === "ios") {
    return (
      <ScreenSafeAreaView
        edges={{ bottom: true }}
        pointerEvents="box-none"
        style={StyleSheet.absoluteFill}
        testID={testID}
      >
        <View pointerEvents="box-none" style={[styles.stack, styles.iosGap]}>
          {children}
        </View>
      </ScreenSafeAreaView>
    )
  }
  return (
    <View
      pointerEvents="box-none"
      style={[
        StyleSheet.absoluteFill,
        styles.stack,
        {
          paddingBottom:
            bottomInset +
            (reservesFloatingAction ? Layout.fabClearance : Spacing.three),
        },
      ]}
      testID={testID}
    >
      {children}
    </View>
  )
}

const styles = StyleSheet.create({
  stack: { flex: 1, justifyContent: "flex-end" },
  iosGap: { paddingBottom: Spacing.two },
})
