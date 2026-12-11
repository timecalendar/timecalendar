import { type ReactNode, useContext } from "react"
import {
  Platform,
  type StyleProp,
  StyleSheet,
  View,
  type ViewStyle,
} from "react-native"

import { useListPalette } from "@/components/chrome"
import type { ButtonLayoutStyle } from "@/design/button/button"
import { groupedShape } from "@/design/list/grouped-shape"
import { RowSeparator } from "@/design/list/list-row"
import {
  ListPlainContext,
  type ListRowPosition,
  ListRowPositionContext,
} from "@/design/list/list-row-position"
import { ListGeometry } from "@/theme"

export type ListCellProps = {
  children: ReactNode
  testID: string
  position?: ListRowPosition | undefined
  // The divider below the cell starts at the text, past a leading element of
  // this width (as on a ListRow with `leading`).
  leadingWidth?: number | undefined
  // Set false when the child Pressable owns the row's padding so Android
  // ripples fill the entire cell edge-to-edge and clip to its rounded corners.
  padded?: boolean | undefined
  style?: StyleProp<ButtonLayoutStyle>
}

// A borderless inset-grouped cell for a control the caller owns — a grouped
// TextField, a DateTimeField, a checklist row. It draws exactly the ListRow
// card: the same fill, corners, padding and inset dividers, so a form's cells
// and a ListSection's rows read as one surface. The cell adds no semantics;
// the control inside carries its own name and role.
export function ListCell({
  children,
  testID,
  position: ownPosition,
  leadingWidth,
  padded = true,
  style,
}: ListCellProps) {
  const palette = useListPalette()
  const contextPosition = useContext(ListRowPositionContext)
  const position = contextPosition ?? ownPosition ?? "single"
  const plain = useContext(ListPlainContext)
  const geometry =
    Platform.OS === "ios" ? ListGeometry.ios : ListGeometry.android
  const content: ViewStyle = padded
    ? {
        minHeight: geometry.rowMinHeight,
        paddingVertical: geometry.rowPaddingVertical,
        paddingHorizontal: ListGeometry.rowPaddingHorizontal,
      }
    : {
        minHeight: geometry.rowMinHeight,
      }
  return (
    <View
      testID={testID}
      style={StyleSheet.flatten([
        styles.container,
        { backgroundColor: plain ? palette.canvas : palette.surface },
        plain ? null : groupedShape(position),
        style,
      ])}
    >
      <View testID={`${testID}-content`} style={[styles.content, content]}>
        {children}
      </View>
      <RowSeparator
        testID={testID}
        position={position}
        leadingBox={leadingWidth}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  container: { width: "100%", overflow: "hidden" },
  content: { justifyContent: "center" },
})
