import { Platform, StyleSheet, View } from "react-native"

import {
  type SeparatorInset,
  separatorInset,
} from "@/design/list/separator-inset"
import { useTheme } from "@/theme"

export type SeparatorProps = {
  inset?: SeparatorInset
  // A list card passes its palette divider (M3 outlineVariant on Android);
  // anything else takes the theme separator.
  color?: string | undefined
  testID?: string | undefined
}

export function Separator({ inset = "none", color, testID }: SeparatorProps) {
  const theme = useTheme()
  return (
    <View
      testID={testID}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ paddingStart: separatorInset(inset) }}
    >
      <View
        style={{
          height: Platform.OS === "ios" ? StyleSheet.hairlineWidth : 1,
          backgroundColor: color ?? theme.separator,
        }}
      />
    </View>
  )
}
