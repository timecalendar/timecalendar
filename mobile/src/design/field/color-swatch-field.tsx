import {
  Platform,
  Pressable,
  type StyleProp,
  StyleSheet,
  View,
} from "react-native"

import { type FieldVariant } from "@/design/field/field-box"
import { fieldErrorHint } from "@/design/field/field-error-hint"
import { haptics } from "@/design/haptics"
import { Icon } from "@/design/icon/icon"
import { MinTouchTarget, Radii, Spacing, StateOpacity, useTheme } from "@/theme"

import { FieldChrome, type TextFieldLayoutStyle } from "./text-field"

export type ColorSwatchOption = { color: string; label: string }

export type ColorSwatchFieldProps = {
  label: string
  options: readonly ColorSwatchOption[]
  value: string
  onChange: (color: string) => void
  testID: string
  error?: string | null
  disabled?: boolean
  // `grouped` sets the label as the quiet caption of a ListCell.
  variant?: FieldVariant
  style?: StyleProp<TextFieldLayoutStyle>
}

// A compact circle, as in Apple Calendar's color row and the M3 color picker.
// The selected swatch carries a white checkmark and an outer ring in its own
// color, set off from the circle by a gap; the ring sits outside the layout box
// so selecting never shifts the row. The hit area is padded to the platform
// touch target.
export const SwatchSize = 32
const RING_WIDTH = 2
const RING_GAP = 2
const RING_OFFSET = -(RING_WIDTH + RING_GAP)
const CHECK_SIZE = 16
const HIT_SLOP = (MinTouchTarget - SwatchSize) / 2

const swatchTestID = (testID: string, color: string) => `${testID}-${color}`

export function ColorSwatchField({
  label,
  options,
  value,
  onChange,
  testID,
  error,
  disabled = false,
  variant = "boxed",
  style,
}: ColorSwatchFieldProps) {
  const theme = useTheme()
  const ios = Platform.OS === "ios"

  return (
    <FieldChrome
      label={label}
      error={error}
      disabled={disabled}
      variant={variant}
      testID={testID}
      style={style}
    >
      <View
        style={[styles.row, variant === "grouped" && styles.groupedRow]}
        accessibilityRole="radiogroup"
      >
        {options.map((option) => {
          const selected = option.color === value
          return (
            <View key={option.color} style={styles.slot}>
              {selected ? (
                <View
                  testID={`${swatchTestID(testID, option.color)}-ring`}
                  pointerEvents="none"
                  style={[styles.ring, { borderColor: option.color }]}
                />
              ) : null}
              <Pressable
                testID={swatchTestID(testID, option.color)}
                // UIKit has no radio trait: VoiceOver reads a selected button.
                accessibilityRole={ios ? "button" : "radio"}
                accessibilityState={
                  ios ? { selected, disabled } : { checked: selected, disabled }
                }
                accessibilityLabel={option.label}
                accessibilityHint={fieldErrorHint(error)}
                disabled={disabled}
                hitSlop={HIT_SLOP}
                onPress={() => {
                  haptics.selection()
                  onChange(option.color)
                }}
                android_ripple={
                  ios || disabled
                    ? undefined
                    : { color: theme.ripple, foreground: true }
                }
                style={({ pressed }) =>
                  StyleSheet.flatten([
                    styles.swatch,
                    {
                      backgroundColor: option.color,
                      opacity:
                        pressed && ios && !disabled ? StateOpacity.pressed : 1,
                    },
                  ])
                }
              >
                {selected ? (
                  <Icon
                    ios="checkmark"
                    android="check"
                    size={CHECK_SIZE}
                    scaling="fixed"
                    iosWeight="bold"
                    color={theme.onPrimary}
                    testID={`${swatchTestID(testID, option.color)}-check`}
                  />
                ) : null}
              </Pressable>
            </View>
          )
        })}
      </View>
    </FieldChrome>
  )
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: Spacing.three,
    paddingVertical: -RING_OFFSET,
    paddingHorizontal: -RING_OFFSET,
  },
  groupedRow: {
    justifyContent: "space-between",
    columnGap: Spacing.one,
    rowGap: Spacing.three,
    paddingHorizontal: 0,
  },
  slot: {
    width: SwatchSize,
    height: SwatchSize,
  },
  ring: {
    position: "absolute",
    top: RING_OFFSET,
    left: RING_OFFSET,
    right: RING_OFFSET,
    bottom: RING_OFFSET,
    borderRadius: Radii.pill,
    borderWidth: RING_WIDTH,
  },
  swatch: {
    width: SwatchSize,
    height: SwatchSize,
    borderRadius: Radii.pill,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
})
