import { type ReactNode, useRef } from "react"
import {
  Platform,
  ScrollView,
  type ScrollViewInstance,
  type StyleProp,
  StyleSheet,
  View,
  type ViewStyle,
} from "react-native"
import {
  KeyboardAvoidingView,
  type KeyboardAwareScrollViewRef,
} from "react-native-keyboard-controller"

import { PageRhythm, type ResponsiveLane, Spacing } from "@/theme"

import { useAdaptiveLayout } from "./adaptive-content"
import { headerScrollProps } from "./header-scroll-props"
import { KeyboardAwareScrollView } from "./keyboard-aware-scroll-view"
import { RevealProvider } from "./reveal"

type KeyboardSafeActionLayoutProps = {
  children: ReactNode
  // Omitted when the screen's actions live in the header (a modal editor with
  // SheetHeader's Save): the layout is then one keyboard-aware scroller that
  // keeps the focused field above the keyboard.
  actions?: ReactNode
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
//
// A field with a keyboard is kept in view by that library. A part that opens in place
// without one (a calendar, a wheel) asks for it itself, with `useReveal`.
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
  const awareScroller = useRef<KeyboardAwareScrollViewRef>(null)
  const plainScroller = useRef<ScrollViewInstance>(null)
  const scrollTestID =
    contentTestID ?? (testID === undefined ? undefined : `${testID}-content`)
  const contentStyle = [
    laneStyle,
    styles.content,
    centered && styles.centered,
    contentContainerStyle,
  ]

  if (actions === undefined) {
    return (
      <View testID={testID} onLayout={onLayout} style={styles.owner}>
        <KeyboardAwareScrollView
          ref={awareScroller}
          {...headerScrollProps(
            centered ? false : (scrollsUnderHeader ?? true),
          )}
          testID={scrollTestID}
          style={styles.scroller}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode={
            Platform.OS === "ios" ? "interactive" : "on-drag"
          }
          bottomOffset={Spacing.four}
          contentContainerStyle={contentStyle}
        >
          <RevealProvider scroller={awareScroller} reachesScreenEdge>
            {children}
          </RevealProvider>
        </KeyboardAwareScrollView>
      </View>
    )
  }

  return (
    <KeyboardAvoidingView
      testID={testID}
      behavior="padding"
      automaticOffset
      onLayout={onLayout}
      style={styles.owner}
    >
      <ScrollView
        ref={plainScroller}
        {...headerScrollProps(centered ? false : (scrollsUnderHeader ?? true))}
        testID={scrollTestID}
        style={styles.scroller}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={contentStyle}
      >
        <RevealProvider scroller={plainScroller} reachesScreenEdge={false}>
          {children}
        </RevealProvider>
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
  // No gap: the form's ListSections space themselves (a section gap each, as
  // in a SwiftUI Form), and a gap on top would double it.
  content: { paddingTop: PageRhythm.contentTop },
  // Centred content is free blocks (a status, a button), not sections.
  centered: { flexGrow: 1, justifyContent: "center", gap: Spacing.three },
  actions: {
    gap: Spacing.two,
    paddingTop: Spacing.three,
    paddingBottom: Spacing.four,
  },
})
