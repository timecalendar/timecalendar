import type { SFSymbol } from "expo-symbols"
import { type ReactNode, useEffect, useMemo, useRef } from "react"
import { Pressable, StyleSheet, View } from "react-native"
import ReanimatedSwipeable, {
  type SwipeableMethods,
} from "react-native-gesture-handler/ReanimatedSwipeable"

import { haptics } from "@/design/haptics"
import { Icon, type MaterialGlyph } from "@/design/icon/icon"
import { SwipeActionsContext } from "@/design/swipe/swipe-actions-context"
import { ThemedText } from "@/design/text/themed-text"
import { IconSize, Radii, Spacing, type ThemeColor, useTheme } from "@/theme"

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

const ACTION_WIDTH = 76
const CIRCLE = 44
const DRAG_OFFSET = 10

// Each circle pairs a glyph with a verified fill: the error wash, the brand
// wash, the selected neutral. The visible label under it carries the name.
const toneColors: Record<
  SwipeActionTone,
  { fill: ThemeColor; glyph: ThemeColor }
> = {
  destructive: { fill: "errorSurface", glyph: "error" },
  brand: { fill: "primarySoft", glyph: "onPrimarySoft" },
  neutral: { fill: "backgroundSelected", glyph: "text" },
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
  return (
    <Pressable
      accessibilityRole="button"
      testID={testID}
      // The row exposes the same action to assistive tech; the swipe-revealed
      // copy stays out of the accessibility tree.
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      onPress={onPress}
      style={styles.action}
    >
      <View style={[styles.circle, { backgroundColor: theme[colors.fill] }]}>
        <Icon
          ios={action.icon.ios}
          android={action.icon.android}
          size={IconSize.large}
          color={theme[colors.glyph]}
          scaling="fixed"
        />
      </View>
      <View>
        <ThemedText type="small" tone="secondary" numberOfLines={1}>
          {action.label}
        </ThemedText>
      </View>
    </Pressable>
  )
}

// A list row with swipe actions (the iOS swipe actions / Android swipe-to-
// reveal pattern) on ReanimatedSwipeable. A light haptic marks the row
// opening; pressing an action runs it and closes the row. Every action is also
// a custom accessibility action of the wrapped ListRow (accessibilityActions
// parity), since VoiceOver and TalkBack users cannot swipe a row open.
export function SwipeableRow({
  children,
  leadingActions = [],
  trailingActions = [],
  resetKey,
  testID,
}: SwipeableRowProps) {
  const swipeable = useRef<SwipeableMethods>(null)

  useEffect(() => {
    swipeable.current?.reset()
  }, [resetKey])

  const accessibilityActions = useMemo(
    () =>
      [...leadingActions, ...trailingActions].map((action) => ({
        id: action.id,
        label: action.label,
        onPress: action.onPress,
      })),
    [leadingActions, trailingActions],
  )

  const renderActions = (actions: readonly SwipeAction[]) =>
    actions.length === 0
      ? undefined
      : (
          _progress: unknown,
          _translation: unknown,
          methods: SwipeableMethods,
        ) => (
          <View style={styles.actions}>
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
          </View>
        )

  const leading = renderActions(leadingActions)
  const trailing = renderActions(trailingActions)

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
        {children}
      </ReanimatedSwipeable>
    </SwipeActionsContext.Provider>
  )
}

const styles = StyleSheet.create({
  actions: { flexDirection: "row", alignItems: "center" },
  action: {
    width: ACTION_WIDTH,
    alignItems: "center",
    justifyContent: "center",
    gap: Spacing.one,
    paddingVertical: Spacing.one,
  },
  circle: {
    width: CIRCLE,
    height: CIRCLE,
    borderRadius: Radii.pill,
    alignItems: "center",
    justifyContent: "center",
  },
})
