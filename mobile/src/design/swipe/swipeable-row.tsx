import type { SFSymbol } from "expo-symbols"
import { type ReactNode, useContext, useEffect, useRef } from "react"
import { Platform, Pressable, StyleSheet, View } from "react-native"
import ReanimatedSwipeable, {
  type SwipeableMethods,
} from "react-native-gesture-handler/ReanimatedSwipeable"
import Animated, {
  type SharedValue,
  useAnimatedStyle,
} from "react-native-reanimated"

import { useListPalette } from "@/components/chrome"
import { haptics } from "@/design/haptics"
import { Icon, type MaterialGlyph } from "@/design/icon/icon"
import { groupedShape } from "@/design/list/grouped-shape"
import {
  type ListRowPosition,
  ListRowPositionContext,
} from "@/design/list/list-row-position"
import { SwipeActionsContext } from "@/design/swipe/swipe-actions-context"
import { ThemedText } from "@/design/text/themed-text"
import {
  IconSize,
  Spacing,
  StateOpacity,
  type ThemeColor,
  useTheme,
} from "@/theme"

export type SwipeActionTone = "destructive" | "brand" | "neutral"

export type SwipeAction = {
  id: string
  label: string
  icon: { ios: SFSymbol; android: MaterialGlyph }
  tone: SwipeActionTone
  onPress: () => void
}

export type SwipeableRowProps = {
  children: ReactNode
  // Revealed by a swipe toward the leading edge (a right swipe in LTR).
  leadingActions?: readonly SwipeAction[] | undefined
  // Revealed by a swipe toward the trailing edge (a left swipe in LTR).
  trailingActions?: readonly SwipeAction[] | undefined
  // Closing the row when the row's data changes (a recycled list cell).
  resetKey?: string | undefined
  testID: string
}

const ACTION_WIDTH = 72
const DRAG_OFFSET = 10
const MIN_LABEL_SCALE = 0.8

// Solid full-height tiles paired with WCAG-AA foreground tokens in both light
// and dark schemes (verified in src/theme/contrast.ts).
const toneColors: Record<
  SwipeActionTone,
  { fill: ThemeColor; foreground: ThemeColor }
> = {
  destructive: { fill: "destructiveStrong", foreground: "onDestructive" },
  brand: { fill: "primaryStrong", foreground: "onPrimary" },
  neutral: { fill: "backgroundSelected", foreground: "text" },
}

// One row open at a time: opening a row closes the one that was open.
const openRow: { current: SwipeableMethods | null } = { current: null }

function ActionButton({
  action,
  testID,
  onPress,
}: {
  action: SwipeAction
  testID: string
  onPress: () => void
}) {
  const theme = useTheme()
  const colors = toneColors[action.tone]
  const ios = Platform.OS === "ios"
  return (
    <Pressable
      accessibilityRole="button"
      testID={testID}
      // The row exposes the same action to assistive tech; the swipe-revealed
      // copy stays out of the accessibility tree.
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      onPress={onPress}
      android_ripple={
        ios ? undefined : { color: theme.ripple, foreground: true }
      }
      style={({ pressed }) => [
        styles.action,
        { backgroundColor: theme[colors.fill] },
        ios && pressed ? styles.pressed : null,
      ]}
    >
      <Icon
        ios={action.icon.ios}
        android={action.icon.android}
        size={IconSize.medium}
        color={theme[colors.foreground]}
        scaling="fixed"
      />
      <View style={styles.labelContainer}>
        <ThemedText
          type="caption"
          themeColor={colors.foreground}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={MIN_LABEL_SCALE}
          style={styles.label}
        >
          {action.label}
        </ThemedText>
      </View>
    </Pressable>
  )
}

function ActionGroup({
  actions,
  side,
  progress,
  position,
  testID,
  methods,
}: {
  actions: readonly SwipeAction[]
  side: "leading" | "trailing"
  progress: SharedValue<number>
  position: ListRowPosition | null
  testID: string
  methods: SwipeableMethods
}) {
  const animatedStyle = useAnimatedStyle(() => ({
    opacity: Math.min(1, Math.max(0, progress.value * 2)),
  }))

  return (
    <Animated.View
      testID={`${testID}-${side}-actions`}
      style={[
        styles.actions,
        side === "trailing" ? styles.trailingGap : styles.leadingGap,
        groupedShape(position ?? "single"),
        animatedStyle,
      ]}
    >
      {actions.map((action) => (
        <ActionButton
          key={action.id}
          action={action}
          testID={`${testID}-${action.id}`}
          onPress={() => {
            methods.close()
            action.onPress()
          }}
        />
      ))}
    </Animated.View>
  )
}

// A list row with swipe actions (the iOS flush full-height rounded tiles /
// Android swipe-to-reveal pattern) on ReanimatedSwipeable. A light haptic
// marks the row opening; pressing an action runs it and closes the row. Every
// action is also a custom accessibility action of the wrapped ListRow
// (accessibilityActions parity), since VoiceOver and TalkBack users cannot
// swipe a row open.
export function SwipeableRow({
  children,
  leadingActions = [],
  trailingActions = [],
  resetKey,
  testID,
}: SwipeableRowProps) {
  const swipeable = useRef<SwipeableMethods>(null)
  const palette = useListPalette()
  const position = useContext(ListRowPositionContext)
  const previousResetKey = useRef(resetKey)

  useEffect(() => {
    if (Object.is(previousResetKey.current, resetKey)) return
    previousResetKey.current = resetKey
    swipeable.current?.reset()
  }, [resetKey])

  useEffect(
    () => () => {
      if (openRow.current !== null && openRow.current === swipeable.current) {
        openRow.current = null
      }
    },
    [],
  )

  const accessibilityActions = [...leadingActions, ...trailingActions].map(
    (action) => ({
      id: action.id,
      label: action.label,
      onPress: action.onPress,
    }),
  )

  const renderActions = (
    actions: readonly SwipeAction[],
    side: "leading" | "trailing",
  ) =>
    actions.length === 0
      ? undefined
      : (
          progress: SharedValue<number>,
          _translation: SharedValue<number>,
          methods: SwipeableMethods,
        ) => (
          <ActionGroup
            actions={actions}
            side={side}
            progress={progress}
            position={position}
            testID={testID}
            methods={methods}
          />
        )

  const leading = renderActions(leadingActions, "leading")
  const trailing = renderActions(trailingActions, "trailing")

  return (
    <SwipeActionsContext.Provider value={accessibilityActions}>
      <ReanimatedSwipeable
        ref={swipeable}
        testID={testID}
        friction={1}
        leftThreshold={ACTION_WIDTH / 2}
        rightThreshold={ACTION_WIDTH / 2}
        overshootLeft={false}
        overshootRight={false}
        dragOffsetFromLeft={DRAG_OFFSET}
        dragOffsetFromRight={-DRAG_OFFSET}
        onSwipeableWillOpen={() => {
          const row = swipeable.current
          if (openRow.current && openRow.current !== row)
            openRow.current.close()
          openRow.current = row
          haptics.impactLight()
        }}
        onSwipeableClose={() => {
          if (openRow.current === swipeable.current) openRow.current = null
        }}
        {...(leading ? { renderLeftActions: leading } : {})}
        {...(trailing ? { renderRightActions: trailing } : {})}
      >
        <View
          testID={`${testID}-content`}
          style={[styles.content, { backgroundColor: palette.canvas }]}
        >
          {children}
        </View>
      </ReanimatedSwipeable>
    </SwipeActionsContext.Provider>
  )
}

const styles = StyleSheet.create({
  content: { width: "100%" },
  actions: {
    flexDirection: "row",
    alignSelf: "stretch",
    overflow: "hidden",
  },
  leadingGap: { marginEnd: Spacing.two },
  trailingGap: { marginStart: Spacing.two },
  action: {
    alignSelf: "stretch",
    width: ACTION_WIDTH,
    alignItems: "center",
    justifyContent: "center",
    gap: Spacing.half,
    paddingHorizontal: Spacing.one,
  },
  labelContainer: { maxWidth: "100%" },
  label: { textAlign: "center" },
  pressed: { opacity: StateOpacity.pressed },
})
