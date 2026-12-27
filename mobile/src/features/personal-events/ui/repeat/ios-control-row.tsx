import type { ReactNode } from "react"
import { StyleSheet, View } from "react-native"

import { ThemedText } from "@/design"
import { Spacing } from "@/theme"

// The control has the name: beside it, the words are not read a second time.
const HIDDEN = {
  accessibilityElementsHidden: true,
  importantForAccessibility: "no-hide-descendants",
} as const

/** iPhone: a name, and a control of the system at the end of its line. */
export function IosControlRow({
  label,
  value,
  children,
}: {
  label: string
  /** For a control that draws no text, such as a stepper. */
  value?: string
  children: ReactNode
}) {
  return (
    <View style={styles.row}>
      <ThemedText {...HIDDEN} style={styles.label}>
        {label}
      </ThemedText>
      <View style={styles.control}>
        {value === undefined ? (
          children
        ) : (
          <View style={styles.value}>
            <ThemedText {...HIDDEN}>{value}</ThemedText>
            {children}
          </View>
        )}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  // The control goes under its label when the text is too large.
  row: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    columnGap: Spacing.three,
    rowGap: Spacing.two,
  },
  label: { flexShrink: 1 },
  control: { flexGrow: 1, flexShrink: 0, alignItems: "flex-end" },
  value: { flexDirection: "row", alignItems: "center", gap: Spacing.twoHalf },
})
