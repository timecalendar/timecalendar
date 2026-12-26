import type { ReactNode } from "react"
import { StyleSheet, View } from "react-native"

import { ThemedText, type ThemedTextType } from "@/design/text/themed-text"
import { ListGeometry, Spacing } from "@/theme"

const ICON_COLUMN = ListGeometry.android.leadingIcon
const GAP = Spacing.four

/** Where the texts of plain rows start, for a heading or a footnote in their column. */
export const PlainRowTextStart =
  ListGeometry.rowPaddingHorizontal + ICON_COLUMN + GAP

export type PlainRowProps = {
  /** An icon, a swatch or a control of 24 dp at most. */
  leading: ReactNode
  /** The step of the first line of the text. */
  firstLine?: ThemedTextType | undefined
  /** 48 dp in place of 56, for a fact that takes no touch. */
  compact?: boolean | undefined
  children: ReactNode
  testID?: string | undefined
}

/**
 * A row of a Material page about one thing: the icons in a column under the back arrow,
 * the texts in a column of their own, no card and no line between two rows. One line of
 * body text makes a row of 56 dp.
 *
 * Use it on Android for the details of an event, a fact or a task in each row. A list of
 * things to open is made of `ListRow`, a form of `FormRow` or `ListCell`, and iPhone keeps
 * its cards.
 * The row adds no semantics: what it holds has its own name and role.
 */
export function PlainRow({
  leading,
  firstLine = "body",
  compact = false,
  children,
  testID,
}: PlainRowProps) {
  return (
    <View testID={testID} style={[styles.row, compact && styles.compact]}>
      <View style={styles.leading}>
        {/* An empty line of the same text gives the column the height of the first line,
            so the icon stands on the middle of that line at every text size. */}
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          <ThemedText type={firstLine} accessibilityRole="none">
            {" "}
          </ThemedText>
        </View>
        <View style={styles.onFirstLine}>{leading}</View>
      </View>
      <View style={styles.text}>{children}</View>
    </View>
  )
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    gap: GAP,
    paddingHorizontal: ListGeometry.rowPaddingHorizontal,
    paddingVertical: Spacing.three,
  },
  compact: { paddingVertical: Spacing.twoHalf },
  leading: { width: ICON_COLUMN, alignSelf: "flex-start" },
  onFirstLine: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
  },
  text: { flex: 1 },
})
