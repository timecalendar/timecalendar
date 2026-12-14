import { Platform, StyleSheet, View } from "react-native"

import { useListPalette } from "@/components/chrome"
import { ThemedText } from "@/design"
import {
  ListGeometry,
  PageRhythm,
  Radii,
  Spacing,
  useIsAccessibilityTextSize,
  useTheme,
} from "@/theme"

export interface ActivitySectionHeaderProps {
  syncTime: string
  calendarName: string
  unreadLabel?: string | undefined
  separated?: boolean | undefined
  pinned?: boolean | undefined
  accessibilityLabel: string
  testID: string
}

/**
 * Sticky batch header anchored by the sync timestamp on the left (with an
 * explicit unread pill when the batch is new) and the calendar name on the
 * right.
 */
export function ActivitySectionHeader({
  syncTime,
  calendarName,
  unreadLabel,
  separated = false,
  pinned = false,
  accessibilityLabel,
  testID,
}: ActivitySectionHeaderProps) {
  const theme = useTheme()
  const palette = useListPalette()
  const accessibilitySize = useIsAccessibilityTextSize()
  const isUnread = unreadLabel !== undefined

  return (
    <View
      accessible
      accessibilityRole="header"
      accessibilityLabel={accessibilityLabel}
      testID={testID}
      style={[
        styles.container,
        accessibilitySize ? styles.stacked : styles.row,
        separated && styles.separated,
        pinned && { backgroundColor: palette.canvas },
      ]}
    >
      <View style={styles.leadingCluster}>
        <ThemedText
          type="label"
          tone={isUnread ? "primary" : "secondary"}
          numberOfLines={accessibilitySize ? 4 : 2}
        >
          {syncTime}
        </ThemedText>
        {isUnread ? (
          <View
            style={[
              styles.unreadPill,
              { backgroundColor: theme.informationalSoft },
            ]}
          >
            <ThemedText
              type="caption"
              themeColor="informational"
              numberOfLines={1}
            >
              {unreadLabel}
            </ThemedText>
          </View>
        ) : null}
      </View>
      <ThemedText
        type="footnote"
        tone="secondary"
        numberOfLines={4}
        style={accessibilitySize ? undefined : styles.calendarRight}
      >
        {calendarName}
      </ThemedText>
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: ListGeometry.rowPaddingHorizontal,
    paddingBottom: Platform.select(PageRhythm.sectionHeaderGap),
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: Spacing.two,
  },
  stacked: {
    flexDirection: "column",
    alignItems: "flex-start",
    gap: Spacing.one,
  },
  separated: { paddingTop: PageRhythm.sectionGap },
  leadingCluster: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: Spacing.two,
    flexShrink: 1,
  },
  unreadPill: {
    borderRadius: Radii.pill,
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.half,
  },
  calendarRight: {
    flexShrink: 1,
    textAlign: "right",
  },
})
