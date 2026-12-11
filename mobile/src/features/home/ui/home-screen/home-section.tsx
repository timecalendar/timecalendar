import { StyleSheet, View } from "react-native"

import { Button, joinRowName, ThemedText } from "@/design"
import { ListGeometry, PageRhythm, Spacing } from "@/theme"

export type HomeSectionAction = {
  label: string
  accessibilityLabel: string
  hint: string
  onPress: () => void
  testID: string
}

/**
 * Sentence-case header above a grouped Home section card: crisp title on the
 * left, optional trailing text link ("See all") on the right.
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
  return (
    <View style={[styles.header, flush ? styles.flush : null]}>
      <ThemedText
        accessibilityRole="header"
        accessibilityLabel={joinRowName([title])}
        testID={testID}
        type="headline"
        tone="secondary"
        numberOfLines={2}
        style={styles.title}
      >
        {title}
      </ThemedText>
      {action === undefined ? null : (
        <Button
          variant="text"
          size="small"
          accessibilityRole="link"
          label={action.label}
          accessibilityLabel={action.accessibilityLabel}
          accessibilityHint={action.hint}
          onPress={action.onPress}
          testID={action.testID}
        />
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: Spacing.two,
    paddingHorizontal: Spacing.one,
    paddingTop: PageRhythm.sectionGap,
    paddingBottom: Spacing.one + Spacing.half,
  },
  flush: { paddingTop: 0 },
  title: {
    flex: 1,
    paddingStart: ListGeometry.rowPaddingHorizontal - Spacing.one - Spacing.two,
  },
})
