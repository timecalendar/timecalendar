import { useRef } from "react"
import { Pressable, StyleSheet, View } from "react-native"

import type { MenuComponentRef } from "@/components/chrome/expo-ui"
import { FullWidthMenuView } from "@/components/chrome/full-width-menu-view"
import { Icon } from "@/design/icon/icon"
import { joinRowName } from "@/design/list/row-name"
import { ThemedText } from "@/design/text/themed-text"
import { ChevronMaxFontScale, Radii, Spacing, useTheme } from "@/theme"

export type AndroidSelectFieldOption<Value extends string> = {
  value: Value
  label: string
}

export type AndroidSelectFieldProps<Value extends string> = {
  /** The name of the choice, read before it: "Unit". */
  label: string
  value: Value
  options: readonly AndroidSelectFieldOption<Value>[]
  onSelect: (value: Value) => void
  testID: string
}

// The outlined field of Material, as the text and number fields of Compose draw it.
const FIELD_HEIGHT = 56
const ARROW_SIZE = 24

/**
 * Android only: one choice among a few, in a field that opens a menu under it. Use it
 * beside another outlined field, such as `AndroidNumberField`. A setting alone on its
 * line takes `NativeListRadioDialog`. An iPhone has `IosMenuRow`.
 */
export function AndroidSelectField<Value extends string>({
  label,
  value,
  options,
  onSelect,
  testID,
}: AndroidSelectFieldProps<Value>) {
  const theme = useTheme()
  const menu = useRef<MenuComponentRef>(null)
  const picked = options.find((option) => option.value === value)
  return (
    <FullWidthMenuView
      ref={menu}
      testID={`${testID}-menu`}
      actions={options.map((option) => ({
        id: option.value,
        title: option.label,
        state: option.value === value ? "on" : "off",
      }))}
      onPressAction={({ nativeEvent }) => {
        const next = options.find(
          (option) => option.value === nativeEvent.event,
        )
        if (next) onSelect(next.value)
      }}
    >
      <Pressable
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={joinRowName([label, picked?.label])}
        onPress={() => menu.current?.show()}
        android_ripple={{ color: theme.ripple }}
        style={[styles.field, { borderColor: theme.outline }]}
      >
        <View style={styles.value}>
          <ThemedText>{picked?.label}</ThemedText>
        </View>
        <Icon
          android="arrow_drop_down"
          size={ARROW_SIZE}
          color={theme.textSecondary}
          scaling="text"
          maxFontSizeMultiplier={ChevronMaxFontScale}
        />
      </Pressable>
    </FullWidthMenuView>
  )
}

const styles = StyleSheet.create({
  field: {
    minHeight: FIELD_HEIGHT,
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.two,
    paddingStart: Spacing.three,
    paddingEnd: Spacing.twoHalf,
    borderWidth: 1,
    borderRadius: Radii.small,
    overflow: "hidden",
  },
  value: { flex: 1 },
})
