import {
  Divider,
  HStack,
  Image,
  Menu,
  Spacer,
  Text,
  Toggle,
  VStack,
} from "@expo/ui/swift-ui"
import {
  accessibilityHidden,
  accessibilityIdentifier,
  accessibilityLabel,
  accessibilityValue,
  contentShape,
  font,
  foregroundStyle,
  frame,
  layoutPriority,
  multilineTextAlignment,
  padding,
  shapes,
} from "@expo/ui/swift-ui/modifiers"
import { Fragment } from "react"
import { StyleSheet, useWindowDimensions } from "react-native"

import type { NativeIcon } from "@/components/chrome/native-icons"
import { SwiftControlHost } from "@/components/chrome/swift-control-host"
import { useRowGeometry } from "@/design/list/grouped-shape"
import { ListGeometry, useIsAccessibilityTextSize, useTheme } from "@/theme"

export type IosMenuRowOption<Value extends string> = {
  value: Value
  label: string
  /** A quiet second line. */
  subtitle?: string | undefined
}

export type IosMenuRowProps<Value extends string> = {
  icon?: NativeIcon["ios"] | undefined
  label: string
  /** What the row says of the picked option, which can be more than its label. */
  valueLabel: string
  /** None when no option is the picked one. */
  value: Value | undefined
  /** The system draws a line between two groups. */
  groups: readonly (readonly IosMenuRowOption<Value>[])[]
  /** Called also for the option that is picked already. */
  onPick: (value: Value) => void
  /** Of the row. An option adds its value to it. */
  testID: string
}

// The column of the icons in a card of the system.
const ICON_WIDTH = 24
const ICON_GAP = 12
const VALUE_GAP = 8

/**
 * Where the names of these rows start, from the padding of the row: what goes on under a
 * row lines up with it. The largest text needs the room, and has no icon.
 */
export function useIosMenuRowIndent(): number {
  const { fontScale } = useWindowDimensions()
  const isLarge = useIsAccessibilityTextSize()
  return isLarge ? 0 : ICON_WIDTH * fontScale + ICON_GAP
}

/**
 * iPhone: a row that opens a menu of the system, with its icon, its name and what is picked.
 * It goes in a `ListCell` without padding, so that the whole row takes the tap. Give it
 * another `key` to close an open menu. Android has a dialog for this.
 */
export function IosMenuRow<Value extends string>({
  icon,
  label,
  valueLabel,
  value,
  groups,
  onPick,
  testID,
}: IosMenuRowProps<Value>) {
  const theme = useTheme()
  const { rowMinHeight, rowPaddingVertical } = useRowGeometry()
  const isLarge = useIsAccessibilityTextSize()
  const iconWidth = useIosMenuRowIndent() - ICON_GAP
  const name = (
    <Text
      modifiers={[
        font({ textStyle: "body" }),
        foregroundStyle(theme.text),
        multilineTextAlignment("leading"),
        layoutPriority(1),
      ]}
    >
      {label}
    </Text>
  )
  const picked = (
    <Text
      modifiers={[
        font({ textStyle: "body" }),
        foregroundStyle(theme.textSecondary),
        multilineTextAlignment(isLarge ? "leading" : "trailing"),
      ]}
    >
      {valueLabel}
    </Text>
  )
  return (
    <SwiftControlHost matchContents={{ vertical: true }} style={styles.host}>
      <Menu
        modifiers={[
          accessibilityIdentifier(testID),
          accessibilityLabel(label),
          accessibilityValue(valueLabel),
        ]}
        label={
          <HStack
            spacing={ICON_GAP}
            modifiers={[
              padding({
                horizontal: ListGeometry.rowPaddingHorizontal,
                vertical: rowPaddingVertical,
              }),
              frame({
                minHeight: rowMinHeight,
                maxWidth: Infinity,
                alignment: "leading",
              }),
              contentShape(shapes.rectangle()),
            ]}
          >
            {icon && !isLarge ? (
              <Image
                systemName={icon}
                modifiers={[
                  font({ textStyle: "body" }),
                  foregroundStyle(theme.textSecondary),
                  frame({ width: iconWidth }),
                  accessibilityHidden(),
                ]}
              />
            ) : null}
            {isLarge ? (
              <VStack alignment="leading" spacing={2}>
                {name}
                {picked}
              </VStack>
            ) : (
              name
            )}
            <Spacer minLength={0} />
            <HStack spacing={VALUE_GAP}>
              {isLarge ? null : picked}
              <Image
                systemName="chevron.up.chevron.down"
                modifiers={[
                  font({ textStyle: "footnote", weight: "medium" }),
                  foregroundStyle(theme.textSecondary),
                  accessibilityHidden(),
                ]}
              />
            </HStack>
          </HStack>
        }
      >
        {groups.map((options, index) => (
          <Fragment key={options[0]?.value}>
            {index > 0 ? <Divider /> : null}
            {options.map((option) => (
              // In a menu, a toggle has the check mark, and two texts are a title and its
              // subtitle.
              <Toggle
                key={option.value}
                isOn={option.value === value}
                onIsOnChange={() => onPick(option.value)}
                modifiers={[
                  accessibilityIdentifier(`${testID}-${option.value}`),
                ]}
              >
                <Text>{option.label}</Text>
                {option.subtitle === undefined ? null : (
                  <Text>{option.subtitle}</Text>
                )}
              </Toggle>
            ))}
          </Fragment>
        ))}
      </Menu>
    </SwiftControlHost>
  )
}

const styles = StyleSheet.create({ host: { width: "100%" } })
