import { type ComponentProps, useState } from "react"
import { type DimensionValue, StyleSheet, View } from "react-native"

import { MenuView } from "@/components/chrome/expo-ui"

export type FullWidthMenuViewProps = ComponentProps<typeof MenuView>

/**
 * A `MenuView` whose trigger fills the width of its slot, for list rows and
 * cards with an iOS long-press context menu.
 *
 * On iOS, `@expo/ui` hosts the trigger in `RNHostView matchContents
 * boundedByHost`. Its shadow node (expo-modules-core `ExpoViewShadowNode`)
 * lays the trigger out as its own Yoga root, with the `Host`'s width only as a
 * maximum. Stretch and `flexGrow` do not apply to a root, so a trigger without
 * a width of its own shrinks to its longest line of text. This wrapper
 * measures the slot and gives the trigger that width in points. Until the
 * first measure the trigger takes `width: "100%"`, which Yoga resolves against
 * the same maximum. The trigger is never flattened: SwiftUI sizes the menu's
 * label from the bounds of the first hosted view.
 *
 * That root has an at-most height (whatever the `Host` may grow to), and the
 * trigger is a column: a child with `flex` or `flexGrow` grows along it and
 * stretches to the whole height on offer. Children size their own height.
 * Re-measures that round to the width already set keep it, so a list cell's
 * repeated layouts do not re-render the row.
 *
 * `style` lays out the slot; `ref`, `testID` and the menu props reach the
 * `MenuView`. The slot and the trigger take the `testID` with a `-slot` and a
 * `-trigger` suffix.
 */
export function FullWidthMenuView({
  style,
  children,
  ...menu
}: FullWidthMenuViewProps) {
  const [width, setWidth] = useState<number | undefined>(undefined)
  const triggerWidth: DimensionValue = width ?? "100%"
  const suffixed = (suffix: string) =>
    menu.testID === undefined ? undefined : `${menu.testID}-${suffix}`
  return (
    <View
      testID={suffixed("slot")}
      style={style}
      onLayout={(event) => {
        const next = event.nativeEvent.layout.width
        setWidth((current) => (sameWidth(current, next) ? current : next))
      }}
    >
      <MenuView {...menu} style={styles.fill}>
        <View
          testID={suffixed("trigger")}
          collapsable={false}
          style={{ width: triggerWidth }}
        >
          {children}
        </View>
      </MenuView>
    </View>
  )
}

/** Widths within half a point lay the trigger out the same. */
function sameWidth(current: number | undefined, next: number): boolean {
  return current !== undefined && Math.abs(current - next) < 0.5
}

const styles = StyleSheet.create({
  fill: { width: "100%" },
})
