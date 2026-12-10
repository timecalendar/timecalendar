import type { ReactNode } from "react"
import {
  ScrollView,
  type StyleProp,
  StyleSheet,
  View,
  type ViewStyle,
} from "react-native"
import { KeyboardAvoidingView } from "react-native-keyboard-controller"

import { type ResponsiveLane, Spacing } from "@/theme"

import { useAdaptiveLayout } from "./adaptive-content"
import { headerScrollProps } from "./header-scroll-props"

type KeyboardSafeActionLayoutProps = {
  children: ReactNode
  actions: ReactNode
  lane?: ResponsiveLane
  testID?: string
  contentTestID?: string
  actionsTestID?: string
  contentContainerStyle?: StyleProp<ViewStyle>
  actionContainerStyle?: StyleProp<ViewStyle>
} & (
  | { contentPlacement?: "top"; scrollsUnderHeader?: boolean }
  | { contentPlacement: "center"; scrollsUnderHeader?: never }
)

// Keyboard avoidance is react-native-keyboard-controller's (KeyboardProvider is
// mounted in the root layout): `automaticOffset` reads the view's true window
// position natively, so the same `padding` behavior keeps the sibling action
// region right above the keyboard on iOS and on Android edge-to-edge, frame by
// frame with the keyboard animation, with no measureInWindow arithmetic here.
export function KeyboardSafeActionLayout({
  children,
  actions,
  lane = "readable",
  testID,
  contentTestID,
  actionsTestID,
  contentContainerStyle,
  actionContainerStyle,
  contentPlacement = "top",
  scrollsUnderHeader,
}: KeyboardSafeActionLayoutProps) {
  const centered = contentPlacement === "center"
  const { laneStyle, onLayout } = useAdaptiveLayout(lane)

  return (
    <KeyboardAvoidingView
      testID={testID}
      behavior="padding"
      automaticOffset
      onLayout={onLayout}
      style={styles.owner}
    >
      <ScrollView
        {...headerScrollProps(centered ? false : (scrollsUnderHeader ?? true))}
        testID={
          contentTestID ??
          (testID === undefined ? undefined : `${testID}-content`)
        }
        style={styles.scroller}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[
          laneStyle,
          styles.content,
          centered && styles.centered,
          contentContainerStyle,
        ]}
      >
        {children}
      </ScrollView>
      <View
        testID={
          actionsTestID ??
          (testID === undefined ? undefined : `${testID}-actions`)
        }
        style={[laneStyle, styles.actions, actionContainerStyle]}
      >
        {actions}
      </View>
    </KeyboardAvoidingView>
  )
}

const styles = StyleSheet.create({
  owner: { flex: 1 },
  scroller: { flex: 1 },
  content: { paddingTop: Spacing.four, gap: Spacing.three },
  centered: { flexGrow: 1, justifyContent: "center" },
  actions: {
    gap: Spacing.two,
    paddingTop: Spacing.three,
    paddingBottom: Spacing.four,
  },
})
