import type { ReactNode } from "react"
import {
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
  type ViewStyle,
} from "react-native"

import { Icon, type MaterialGlyph } from "@/design/icon/icon"
import { joinRowName } from "@/design/list/row-name"
import { Separator } from "@/design/list/separator"
import { ThemedText } from "@/design/text/themed-text"
import {
  ListGeometry,
  Spacing,
  StateOpacity,
  TypeRamp,
  useDestructiveTextColor,
  useTheme,
} from "@/theme"

// Material's full-screen form: the icons stand in a column under the close button of
// the bar, the fields in a column of their own.
const ICON_START = 28
const ICON_SIZE = ListGeometry.android.leadingIcon
const ICON_GAP = 12
// A date button is the highest thing on a first line.
const FIRST_LINE = 40

/** The height of a line of body text, and of the first line of a row around it. */
function useFirstLine() {
  const { fontScale } = useWindowDimensions()
  const text = (TypeRamp.body.style.lineHeight ?? 0) * fontScale
  return { text, row: Math.max(FIRST_LINE, text) }
}

function IconColumn({
  icon,
  color,
}: {
  icon: MaterialGlyph | undefined
  color: string
}) {
  const firstLine = useFirstLine()
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.icon, { height: firstLine.row }]}
    >
      {icon ? (
        <Icon android={icon} size={ICON_SIZE} color={color} scaling="fixed" />
      ) : null}
    </View>
  )
}

export type FormGroupProps = {
  /** The first group has no line above it: the bar is there. */
  first?: boolean | undefined
  children: ReactNode
  testID?: string | undefined
}

/** Rows that belong together, under a line that runs across the page. */
export function FormGroup({ first = false, children, testID }: FormGroupProps) {
  return (
    <View testID={testID}>
      {first ? null : <Separator />}
      <View style={first ? styles.firstGroup : styles.group}>{children}</View>
    </View>
  )
}

export type FormRowProps = {
  /** None for a row that goes on with the one above, or for the title of the form. */
  icon?: MaterialGlyph | undefined
  /** The field has several lines: the first one stands beside the icon. */
  multiline?: boolean | undefined
  children: ReactNode
  testID?: string | undefined
}

/**
 * Android: a row of a form that fills the screen, on a `plain` page without padding at
 * its sides. The icon tells what the field is, and stays on its first line when the
 * field grows. Rows go in a `FormGroup`.
 *
 * iPhone keeps `ListCell` in a `ListSection`. The row adds no semantics: the field
 * inside has its own name.
 */
export function FormRow({
  icon,
  multiline = false,
  children,
  testID,
}: FormRowProps) {
  const theme = useTheme()
  const firstLine = useFirstLine()
  const top: ViewStyle | null = multiline
    ? { paddingTop: Spacing.two + (firstLine.row - firstLine.text) / 2 }
    : null
  return (
    <View testID={testID} style={styles.row}>
      <IconColumn icon={icon} color={theme.textSecondary} />
      <View style={[styles.content, top]}>{children}</View>
    </View>
  )
}

export type FormChoiceRowProps = {
  icon?: MaterialGlyph | undefined
  label: string
  /** What is picked now, under the label. */
  value: string
  /** Opens the choices, in a dialog. */
  onPress: () => void
  testID: string
}

/** A `FormRow` for one choice among a few, such as how an event repeats. */
export function FormChoiceRow({
  icon,
  label,
  value,
  onPress,
  testID,
}: FormChoiceRowProps) {
  const theme = useTheme()
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={joinRowName([label, value])}
      onPress={onPress}
      android_ripple={{ color: theme.ripple, foreground: true }}
      style={[styles.row, styles.choice]}
    >
      <IconColumn icon={icon} color={theme.textSecondary} />
      <View style={styles.content}>
        <ThemedText>{label}</ThemedText>
        <ThemedText type="small" tone="secondary">
          {value}
        </ThemedText>
      </View>
      <Icon
        android="arrow_drop_down"
        size={ICON_SIZE}
        color={theme.textSecondary}
        scaling="fixed"
      />
    </Pressable>
  )
}

export type FormActionRowProps = {
  icon: MaterialGlyph
  label: string
  onPress: () => void
  /** Deletes or loses something: the icon and the label take the red of such an action. */
  destructive?: boolean | undefined
  disabled?: boolean | undefined
  testID: string
}

/** A `FormRow` that is one button, such as the one that deletes at the end of a form. */
export function FormActionRow({
  icon,
  label,
  onPress,
  destructive = false,
  disabled = false,
  testID,
}: FormActionRowProps) {
  const theme = useTheme()
  const destructiveColor = useDestructiveTextColor()
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      android_ripple={{ color: theme.ripple, foreground: true }}
      style={[styles.row, disabled && styles.disabled]}
    >
      <IconColumn
        icon={icon}
        color={destructive ? destructiveColor : theme.textSecondary}
      />
      <View style={styles.content}>
        <ThemedText
          style={{ color: destructive ? destructiveColor : theme.text }}
        >
          {label}
        </ThemedText>
      </View>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  firstGroup: { paddingBottom: Spacing.two },
  group: { paddingVertical: Spacing.two },
  row: {
    flexDirection: "row",
    gap: ICON_GAP,
    paddingStart: ICON_START,
    paddingEnd: ListGeometry.rowPaddingHorizontal,
  },
  // The icon and the arrow stand in the middle of the two lines.
  choice: { alignItems: "center" },
  disabled: { opacity: StateOpacity.disabled },
  icon: {
    width: ICON_SIZE,
    justifyContent: "center",
    marginVertical: Spacing.two,
  },
  // The height of the row is here and not around it: Android gives a touch to a field
  // only inside its parent.
  content: {
    flex: 1,
    justifyContent: "center",
    paddingVertical: Spacing.two,
  },
})
