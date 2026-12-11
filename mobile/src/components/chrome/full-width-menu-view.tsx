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
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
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

const styles = StyleSheet.create({
  fill: { width: "100%" },
})
