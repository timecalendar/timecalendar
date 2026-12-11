import { Platform, Pressable, StyleSheet, View } from "react-native"

import { joinRowName, ThemedText } from "@/design"
import { Spacing, StateOpacity, useTheme } from "@/theme"

export type HomeSectionAction = {
  label: string
  accessibilityLabel: string
  hint: string
  onPress: () => void
  testID: string
}

const ACTION_HIT_SLOP = {
  top: Spacing.twoHalf,
  bottom: Spacing.twoHalf,
  left: Spacing.twoHalf,
  right: Spacing.twoHalf,
}

/**
 * Sentence-case header above a grouped Home section card: crisp muted label on
 * the left, optional compact trailing link ("See all") on the right. Uses
 * hitSlop instead of a 48dp flex box so the title sits tightly (~8px) over its
 * card while keeping a full accessible touch target.
 */
export function HomeSectionHeader({
  title,
  action,
  flush = false,
  testID,
}: {
  title: string
  action?: HomeSectionAction | undefined
  flush?: boolean
  testID: string
}) {
  const theme = useTheme()
  return (
    <View style={[styles.header, flush ? styles.flush : null]}>
      <ThemedText
        accessibilityRole="header"
        accessibilityLabel={joinRowName([title])}
        testID={testID}
        type="label"
        tone="secondary"
        numberOfLines={2}
        style={styles.title}
      >
        {title}
      </ThemedText>
      {action === undefined ? null : (
        <Pressable
          testID={action.testID}
          accessibilityRole="link"
          accessibilityLabel={action.accessibilityLabel}
          accessibilityHint={action.hint}
          hitSlop={ACTION_HIT_SLOP}
          onPress={action.onPress}
          android_ripple={
            Platform.OS === "ios"
              ? undefined
              : { color: theme.ripple, borderless: true }
          }
          style={({ pressed }) =>
            pressed && Platform.OS === "ios" ? styles.pressed : null
          }
        >
          <View>
            <ThemedText type="label" tone="action">
              {action.label}
            </ThemedText>
          </View>
        </Pressable>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  header: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
    gap: Spacing.two,
    paddingHorizontal: Spacing.one,
    paddingTop: Spacing.three + Spacing.half,
    paddingBottom: Spacing.two,
  },
  flush: { paddingTop: 0 },
  title: { flex: 1 },
  pressed: { opacity: StateOpacity.pressed },
})
