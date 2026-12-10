import { Platform, StyleSheet, type ViewStyle } from "react-native"

import { useListPalette } from "@/components/chrome"
import { Radii, Spacing, type ThemeColor, useTheme } from "@/theme"

// The box keeps text in place when its border thickens: padding gives back
// whatever the border takes.
export const FieldInset = {
  horizontal: Spacing.three,
  vertical: Spacing.twoHalf,
} as const

type BoxState = { focused: boolean; error: boolean }

// `boxed` draws the field's own outlined box. `grouped` draws none: the field
// sits in a ListCell, whose card is the box.
export type FieldVariant = "boxed" | "grouped"

function fieldBorder({ focused, error }: BoxState): {
  width: number
  color: ThemeColor
} {
  if (Platform.OS === "ios") {
    return error
      ? { width: 1, color: "error" }
      : { width: StyleSheet.hairlineWidth, color: "outline" }
  }
  return {
    width: focused ? 2 : 1,
    color: error ? "error" : focused ? "primary" : "outline",
  }
}

export type FieldBox = {
  borderWidth: number
  inset: { horizontal: number; vertical: number }
  style: ViewStyle[]
}

export function useFieldBoxStyle(
  state: BoxState,
  variant: FieldVariant = "boxed",
): FieldBox {
  const theme = useTheme()
  // On a grouped page the box takes the card fill, so it reads against the
  // grey canvas the same way a grouped row does.
  const palette = useListPalette()
  const border = fieldBorder(state)
  const ios = Platform.OS === "ios"
  if (variant === "grouped") {
    return { borderWidth: 0, inset: { horizontal: 0, vertical: 0 }, style: [] }
  }
  return {
    inset: FieldInset,
    borderWidth: border.width,
    style: [
      styles.box,
      ios ? styles.iosBox : styles.androidBox,
      {
        borderWidth: border.width,
        borderColor: theme[border.color],
        backgroundColor: ios ? palette.surface : "transparent",
      },
    ],
  }
}

const styles = StyleSheet.create({
  box: { overflow: "hidden" },
  iosBox: { borderRadius: Radii.medium, borderCurve: "continuous" },
  androidBox: { borderRadius: Radii.small },
})
