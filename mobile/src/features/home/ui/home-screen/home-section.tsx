import { StyleSheet, View } from "react-native"

import { Button, joinRowName, ThemedText } from "@/design"
import { ListGeometry, PageRhythm, Spacing } from "@/theme"

/**
 * Sections on the open canvas bleed out by the rows' own horizontal padding so
 * row text lines up cleanly with the page margin and the Focal Stage edge.
 */
export const homeCanvasBleed = {
  marginHorizontal: -ListGeometry.rowPaddingHorizontal,
} as const

export type HomeSectionAction = {
  label: string
  accessibilityLabel: string
  hint: string
  onPress: () => void
  testID: string
}

/**
 * An open-canvas section header on Home: crisp headline title on the left,
 * optional quiet detail beneath it, and one trailing text link.
 */
export function HomeSectionHeader({
  title,
  detail,
  action,
  flush = false,
  testID,
}: {
  title: string
  detail?: string | undefined
  action?: HomeSectionAction | undefined
  flush?: boolean
  testID: string
}) {
  return (
    <View style={[styles.header, flush ? styles.flush : null]}>
      <View
        accessible
        accessibilityRole="header"
        accessibilityLabel={joinRowName([title, detail])}
        testID={testID}
        style={styles.headerText}
      >
        <ThemedText type="headline" numberOfLines={2}>
          {title}
        </ThemedText>
        {detail === undefined ? null : (
          <ThemedText
            type="footnote"
            tone="secondary"
            numberOfLines={3}
            testID={`${testID}-detail`}
          >
            {detail}
          </ThemedText>
        )}
      </View>
      {action === undefined ? null : (
        <Button
          variant="text"
          size="small"
          accessibilityRole="link"
          label={`${action.label} ›`}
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
    gap: Spacing.two,
    paddingHorizontal: ListGeometry.rowPaddingHorizontal,
    paddingTop: PageRhythm.sectionGap,
    paddingBottom: Spacing.one,
  },
  flush: { paddingTop: 0 },
  headerText: { flex: 1, gap: Spacing.half },
})
