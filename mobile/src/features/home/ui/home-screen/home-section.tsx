import type { ReactNode } from "react"
import { Platform, Pressable, StyleSheet, View } from "react-native"

import { useListPalette } from "@/components/chrome"
import { groupedRadius, joinRowName, ThemedText } from "@/design"
import {
  ListGeometry,
  MinTouchTarget,
  PageRhythm,
  Spacing,
  StateOpacity,
  useTheme,
} from "@/theme"

// Home's hierarchy: today (or, once today is done, the next active day) sits
// in the screen's one card; what comes after sits on the canvas under quiet
// headers, so it never outweighs the day in hand.

/** The screen's one card, holding the day in hand. */
export function HomeDayCard({
  testID,
  children,
}: {
  testID?: string | undefined
  children: ReactNode
}) {
  const palette = useListPalette()
  return (
    <View
      testID={testID}
      style={[
        styles.card,
        { backgroundColor: palette.surface, borderRadius: groupedRadius() },
      ]}
    >
      {children}
    </View>
  )
}

export type HomeSectionAction = {
  label: string
  accessibilityLabel: string
  hint: string
  onPress: () => void
  testID: string
}

/**
 * A secondary section's header on the canvas: a quiet title (with an optional
 * tag such as "Next week"), a detail line under it, and one trailing link.
 */
export function HomeSectionHeader({
  title,
  tag,
  detail,
  action,
  flush = false,
  testID,
}: {
  title: string
  tag?: string | undefined
  detail?: string | undefined
  action?: HomeSectionAction | undefined
  /** At the top of the page, where the summary line already spaces it. */
  flush?: boolean
  testID: string
}) {
  const theme = useTheme()
  const ios = Platform.OS === "ios"
  return (
    <View style={[styles.header, flush ? styles.flush : null]}>
      <View
        accessible
        accessibilityRole="header"
        accessibilityLabel={joinRowName([title, tag, detail])}
        testID={testID}
        style={styles.headerText}
      >
        <View style={styles.titleLine}>
          <ThemedText type="label" tone="secondary" numberOfLines={2}>
            {title}
          </ThemedText>
          {tag === undefined ? null : (
            <ThemedText
              type="footnote"
              tone="secondary"
              testID={`${testID}-tag`}
              style={[styles.tag, { backgroundColor: theme.backgroundElement }]}
            >
              {tag}
            </ThemedText>
          )}
        </View>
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
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={action.accessibilityLabel}
          accessibilityHint={action.hint}
          onPress={action.onPress}
          testID={action.testID}
          hitSlop={Spacing.one}
          android_ripple={
            ios ? undefined : { color: theme.ripple, borderless: true }
          }
          style={({ pressed }) => [
            styles.action,
            ios && pressed ? styles.pressed : null,
          ]}
        >
          <ThemedText type="label" tone="action">
            {`${action.label} ›`}
          </ThemedText>
        </Pressable>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  card: { padding: Spacing.one, overflow: "hidden" },
  header: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: Spacing.two,
    paddingHorizontal: ListGeometry.rowPaddingHorizontal,
    paddingTop: PageRhythm.sectionGap,
    paddingBottom: Spacing.one,
  },
  flush: { paddingTop: 0 },
  headerText: { flex: 1, gap: Spacing.half },
  titleLine: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: Spacing.one,
  },
  tag: {
    overflow: "hidden",
    borderRadius: Spacing.one,
    paddingHorizontal: Spacing.one,
  },
  action: { minHeight: MinTouchTarget, justifyContent: "center" },
  pressed: { opacity: StateOpacity.pressed },
})
