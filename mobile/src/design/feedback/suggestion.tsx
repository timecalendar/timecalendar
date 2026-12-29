import { Pressable, StyleSheet, View } from "react-native"

import { Icon, type IconProps } from "@/design/icon/icon"
import { ThemedText } from "@/design/text/themed-text"
import {
  IconSize,
  MinTouchTarget,
  Radii,
  Spacing,
  StateOpacity,
  useTheme,
} from "@/theme"

export type SuggestionProps = {
  icon: Pick<IconProps, "ios" | "android">
  title: string
  action: string
  dismissLabel: string
  onPress: () => void
  onDismiss: () => void
  testID: string
}

// For optional setup below the student's primary content. Keep the two
// actions separate so dismissing never navigates, including with a screen reader.
export function Suggestion({
  icon,
  title,
  action,
  dismissLabel,
  onPress,
  onDismiss,
  testID,
}: SuggestionProps) {
  const theme = useTheme()
  return (
    <View style={[styles.card, { backgroundColor: theme.surfaceGrouped }]}>
      <Pressable
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={`${title} ${action}`}
        onPress={onPress}
        style={({ pressed }) => [styles.content, pressed && styles.pressed]}
      >
        <Icon
          {...icon}
          size={IconSize.large}
          scaling="fixed"
          color={theme.actionText}
        />
        <View style={styles.text}>
          <ThemedText type="headline">{title}</ThemedText>
          <ThemedText type="label" tone="action">
            {action}
          </ThemedText>
        </View>
      </Pressable>
      <Pressable
        testID={`${testID}-dismiss`}
        accessibilityRole="button"
        accessibilityLabel={dismissLabel}
        style={({ pressed }) => [styles.dismiss, pressed && styles.pressed]}
        onPress={onDismiss}
      >
        <Icon
          ios="xmark"
          android="close"
          size={IconSize.medium}
          scaling="fixed"
          color={theme.textSecondary}
        />
      </Pressable>
    </View>
  )
}

const styles = StyleSheet.create({
  card: { flexDirection: "row", borderRadius: Radii.large },
  content: {
    flex: 1,
    flexDirection: "row",
    gap: Spacing.three,
    paddingStart: Spacing.four,
    paddingVertical: Spacing.three,
  },
  text: { flex: 1, gap: Spacing.one },
  dismiss: {
    width: MinTouchTarget,
    height: MinTouchTarget,
    alignItems: "center",
    justifyContent: "center",
  },
  pressed: { opacity: StateOpacity.pressed },
})
