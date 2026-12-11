import type { SFSymbol } from "expo-symbols"
import type { ReactNode } from "react"
import { StyleSheet, View } from "react-native"

import { Icon, type MaterialGlyph } from "@/design"
import { IconSize, useTheme } from "@/theme"

import type { AgendaColumns } from "./agenda-columns"

// The leading slot of a grouped row on Home: as wide as the agenda's time
// column and bar together, so the row's text starts on the titles' column.
export function ColumnLeading({
  columns,
  children,
}: {
  columns: AgendaColumns
  children: ReactNode
}) {
  return (
    <View style={[styles.leading, { width: columns.leadingWidth }]}>
      {children}
    </View>
  )
}

/** A plain glyph in the time column, for a row that is not a day. */
export function ColumnGlyph({
  ios,
  android,
  columns,
}: {
  ios: SFSymbol
  android: MaterialGlyph
  columns: AgendaColumns
}) {
  const theme = useTheme()
  return (
    <ColumnLeading columns={columns}>
      <Icon
        ios={ios}
        android={android}
        size={IconSize.large}
        color={theme.textSecondary}
        scaling="fixed"
      />
    </ColumnLeading>
  )
}

const styles = StyleSheet.create({
  leading: { flexDirection: "row", alignItems: "center" },
})
