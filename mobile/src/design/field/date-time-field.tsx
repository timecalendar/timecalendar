import { fromZonedTime, toZonedTime } from "date-fns-tz"
import { type ReactNode, useState } from "react"
import {
  Platform,
  Pressable,
  type StyleProp,
  StyleSheet,
  View,
} from "react-native"

import { DateTimePicker } from "@/components/chrome"
import { type FieldVariant, useFieldBoxStyle } from "@/design/field/field-box"
import { fieldErrorHint } from "@/design/field/field-error-hint"
import {
  FieldChrome,
  type TextFieldLayoutStyle,
} from "@/design/field/text-field"
import { ThemedText } from "@/design/text/themed-text"
import { useColorScheme } from "@/hooks/use-color-scheme"
import { useUses24HourClock } from "@/hooks/use-uses-24-hour-clock"
import { MinTouchTarget, Spacing } from "@/theme"

export type DateTimeFieldProps = {
  label: string
  value: Date
  zone: string
  formatValue: (value: Date) => string
  onChange: (value: Date) => void
  error?: string | null | undefined
  disabled?: boolean
  // `grouped` is the form-row layout for a ListCell: the label leads and the
  // value trails on one line (the iOS picker hugs the trailing edge).
  variant?: FieldVariant
  testID?: string
  style?: StyleProp<TextFieldLayoutStyle>
}

type AndroidStep =
  | { kind: "closed" }
  | { kind: "date" }
  | { kind: "time"; pending: Date }

const onPicked =
  (commit: (date: Date) => void) => (_event: unknown, date: Date) =>
    commit(date)

// The Compose dialogs can confirm with no selection, surfacing an invalid or
// epoch Date; that is a cancel, not 1970.
function isPickedDate(date: Date): boolean {
  const time = date.getTime()
  return Number.isFinite(time) && time !== 0
}

// The chrome picker takes and reports device-local Dates (ADR 066); this field
// owns the display-zone conversion around it. Android's dialog picks a date or
// a time, never both, so the row chains a date dialog then a time dialog and
// commits them together; each dialog opens on mount, under its own key.
export function DateTimeField({
  label,
  value,
  zone,
  formatValue,
  onChange,
  error,
  disabled = false,
  variant = "boxed",
  testID,
  style,
}: DateTimeFieldProps) {
  const grouped = variant === "grouped"
  const [step, setStep] = useState<AndroidStep>({ kind: "closed" })
  if (disabled && step.kind !== "closed") setStep({ kind: "closed" })
  const uses24HourClock = useUses24HourClock()
  // The native picker follows the OS scheme, not the Settings override.
  const themeVariant = useColorScheme() === "dark" ? "dark" : "light"
  const box = useFieldBoxStyle(
    { focused: false, error: Boolean(error) },
    variant,
  )
  const wallClock = toZonedTime(value, zone)
  const commit = (date: Date) => onChange(fromZonedTime(date, zone))

  if (Platform.OS !== "android") {
    const picker = (
      <DateTimePicker
        {...(testID !== undefined ? { testID } : {})}
        mode="datetime"
        themeVariant={themeVariant}
        value={wallClock}
        disabled={disabled}
        alignment={grouped ? "trailing" : "leading"}
        accessibilityLabel={label}
        onValueChange={onPicked(commit)}
      />
    )
    if (grouped) {
      return (
        <GroupedRow
          label={label}
          error={error}
          disabled={disabled}
          testID={testID}
          style={style}
        >
          <View style={styles.trailing}>{picker}</View>
        </GroupedRow>
      )
    }
    return (
      <FieldChrome
        label={label}
        error={error}
        disabled={disabled}
        testID={testID}
        style={style}
      >
        {picker}
      </FieldChrome>
    )
  }

  // TalkBack reads a focusable node's name instead of its child text, so the
  // name carries the value.
  const display = formatValue(value)
  const Container = grouped ? GroupedRow : FieldChrome
  return (
    <Container
      label={label}
      error={error}
      disabled={disabled}
      testID={testID}
      style={style}
    >
      <Pressable
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={`${label}, ${display}`}
        accessibilityHint={fieldErrorHint(error)}
        accessibilityState={{ disabled }}
        disabled={disabled}
        onPress={() => setStep({ kind: "date" })}
        style={StyleSheet.flatten([
          ...box.style,
          styles.row,
          grouped ? styles.trailing : null,
          {
            paddingHorizontal: box.inset.horizontal - box.borderWidth,
            paddingVertical: box.inset.vertical - box.borderWidth,
          },
        ])}
      >
        <ThemedText
          tone={grouped ? "secondary" : "primary"}
          style={grouped ? styles.trailingText : undefined}
        >
          {display}
        </ThemedText>
      </Pressable>
      {step.kind === "date" && (
        <DateTimePicker
          key="date"
          mode="date"
          presentation="dialog"
          themeVariant={themeVariant}
          value={wallClock}
          onValueChange={onPicked((day) =>
            setStep(
              isPickedDate(day)
                ? { kind: "time", pending: day }
                : { kind: "closed" },
            ),
          )}
          onDismiss={() => setStep({ kind: "closed" })}
        />
      )}
      {step.kind === "time" && (
        <DateTimePicker
          key="time"
          mode="time"
          presentation="dialog"
          themeVariant={themeVariant}
          value={step.pending}
          {...(uses24HourClock !== null ? { is24Hour: uses24HourClock } : {})}
          onValueChange={onPicked((date) => {
            setStep({ kind: "closed" })
            if (isPickedDate(date)) commit(date)
          })}
          onDismiss={() => setStep({ kind: "closed" })}
        />
      )}
    </Container>
  )
}

type GroupedRowProps = {
  label: string
  error?: string | null | undefined
  disabled?: boolean
  testID?: string | undefined
  style?: StyleProp<TextFieldLayoutStyle>
  children: ReactNode
}

// The control carries the label as its accessible name, so the visible label
// beside it is hidden from assistive tech rather than read twice.
function GroupedRow({
  label,
  error,
  disabled = false,
  testID,
  style,
  children,
}: GroupedRowProps) {
  return (
    <FieldChrome
      label=""
      error={error}
      disabled={disabled}
      variant="grouped"
      testID={testID}
      style={style}
    >
      <View style={styles.groupedRow}>
        <ThemedText
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          {...(testID === undefined ? {} : { testID: `${testID}-label` })}
          style={styles.groupedLabel}
        >
          {label}
        </ThemedText>
        {children}
      </View>
    </FieldChrome>
  )
}

const styles = StyleSheet.create({
  row: {
    minHeight: MinTouchTarget,
    justifyContent: "center",
  },
  groupedRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: Spacing.three,
  },
  groupedLabel: { flexShrink: 1 },
  trailing: { flexGrow: 1, alignItems: "flex-end" },
  trailingText: { textAlign: "right" },
})
