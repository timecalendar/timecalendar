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

export type ColorSwatchSize = "regular" | "small"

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
  // `small` is for a form that already shows the color somewhere else, as the
  // card of an event in a sheet: the circles take less room on their line.
  size?: ColorSwatchSize
  style?: StyleProp<TextFieldLayoutStyle>
}

// A compact circle, as in Apple Calendar's color row and the M3 color picker.
// The selected swatch carries a white checkmark and an outer ring in its own
// color, set off from the circle by a gap; the ring sits outside the layout box
// so selecting never shifts the row. The hit area is padded to the platform
// touch target.
export const SwatchSize = 32
const RING_WIDTH = 2

function swatchMeasures(swatch: number, ringGap: number, check: number) {
  const ringReach = RING_WIDTH + ringGap
  return {
    circle: { width: swatch, height: swatch },
    ring: {
      top: -ringReach,
      left: -ringReach,
      right: -ringReach,
      bottom: -ringReach,
    },
    ringReach,
    check,
    hitSlop: (MinTouchTarget - swatch) / 2,
  }
}

// The small circle keeps a wider gap: a thin ring close to a small circle reads
// as one thick edge.
const Measures: Record<ColorSwatchSize, ReturnType<typeof swatchMeasures>> = {
  regular: swatchMeasures(SwatchSize, 2, 16),
  small: swatchMeasures(28, 3, 14),
}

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
  size = "regular",
  style,
}: ColorSwatchFieldProps) {
  const measures = Measures[size]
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
        style={[
          styles.row,
          {
            paddingVertical: measures.ringReach,
            paddingHorizontal: measures.ringReach,
          },
          variant === "grouped" && styles.groupedRow,
        ]}
        accessibilityRole="radiogroup"
      >
        {options.map((option) => {
          const selected = option.color === value
          return (
            <View key={option.color} style={measures.circle}>
              {selected ? (
                <View
                  testID={`${swatchTestID(testID, option.color)}-ring`}
                  pointerEvents="none"
                  style={[
                    styles.ring,
                    measures.ring,
                    { borderColor: option.color },
                  ]}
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
                hitSlop={measures.hitSlop}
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
                    measures.circle,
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
                    size={measures.check}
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
  },
  groupedRow: {
    justifyContent: "space-between",
    columnGap: Spacing.one,
    rowGap: Spacing.three,
    paddingHorizontal: 0,
  },
  ring: {
    position: "absolute",
    borderRadius: Radii.pill,
    borderWidth: RING_WIDTH,
  },
  swatch: {
    borderRadius: Radii.pill,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
})
