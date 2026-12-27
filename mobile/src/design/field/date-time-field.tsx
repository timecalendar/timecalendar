import { intlClock, onDayOf } from "@timecalendar/client-core/events"
import { fromZonedTime, toZonedTime } from "date-fns-tz"
import { type ReactNode, useEffect, useEffectEvent, useState } from "react"
import {
  Keyboard,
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
import { MinTouchTarget, Radii, Spacing, useTheme } from "@/theme"

export type DateTimeFieldProps = {
  label: string
  value: Date
  zone: string
  formatValue: (value: Date) => string
  onChange: (value: Date) => void
  // Around a dialog, on Android. The picker of an iPhone does not say that it is open.
  onOpen?: (() => void) | undefined
  onClose?: (() => void) | undefined
  error?: string | null | undefined
  disabled?: boolean
  // `grouped` is the form-row layout for a ListCell: the label leads and the
  // value trails on one line (the iOS picker hugs the trailing edge).
  variant?: FieldVariant
  // Android grouped rows given both formatters split the value into two M3
  // tonal pills, a date and a time, each opening its own dialog, so changing
  // only the time never walks through the date dialog first.
  formatDate?: ((value: Date) => string) | undefined
  formatTime?: ((value: Date) => string) | undefined
  testID?: string
  style?: StyleProp<TextFieldLayoutStyle>
}

type AndroidStep =
  | { kind: "closed" }
  | { kind: "date" }
  | { kind: "time"; pending: Date }
  | { kind: "date-only" }
  | { kind: "time-only" }

// The height of an M3 small button; the hit area is padded to the 48dp target.
const PillHeight = 40
const PillHitSlop = { top: 4, bottom: 4 } as const

const onPicked =
  (commit: (date: Date) => void) => (_event: unknown, date: Date) =>
    commit(date)

// Expo lets no dialog confirm without a selection. An invalid Date is a cancel.
const isPickedDate = (date: Date) => Number.isFinite(date.getTime())

// The hour is read in the display zone alone: the device can skip it on this day. When the
// display zone skips it, it moves forward.
function onPickedDay(value: Date, picked: Date, zone: string): Date {
  const noon = new Date(picked)
  noon.setHours(12, 0, 0, 0)
  const time = { startsAt: value, endsAt: value }
  const day = fromZonedTime(noon, zone)
  return onDayOf(time, day, { zone, clock: intlClock }).startsAt
}

// The chrome picker takes and reports device-local Dates (ADR 066); this field
// owns the display-zone conversion around it. Android's dialog picks a date or
// a time, never both, so the row chains a date dialog then a time dialog and
// commits them together; each dialog opens on mount, under its own key.
export function DateTimeField(props: DateTimeFieldProps) {
  return Platform.OS === "android" ? (
    <AndroidDateTimeField {...props} />
  ) : (
    <IosDateTimeField {...props} />
  )
}

// Android: a text field that keeps the focus brings the keyboard back when the dialog
// closes. An iPhone puts it away by itself.
const dismissKeyboard = () => Keyboard.dismiss()

// The native picker follows the OS scheme, not the Settings override.
function useThemeVariant() {
  return useColorScheme() === "dark" ? "dark" : "light"
}

function IosDateTimeField({
  label,
  value,
  zone,
  onChange,
  error,
  disabled = false,
  variant = "boxed",
  testID,
  style,
}: DateTimeFieldProps) {
  const grouped = variant === "grouped"
  const themeVariant = useThemeVariant()
  const picker = (
    <DateTimePicker
      {...(testID !== undefined ? { testID } : {})}
      mode="datetime"
      themeVariant={themeVariant}
      value={toZonedTime(value, zone)}
      disabled={disabled}
      alignment={grouped ? "trailing" : "leading"}
      accessibilityLabel={label}
      onValueChange={onPicked((date) => onChange(fromZonedTime(date, zone)))}
    />
  )
  const Container = grouped ? GroupedRow : FieldChrome
  return (
    <Container
      label={label}
      error={error}
      disabled={disabled}
      testID={testID}
      style={style}
    >
      {grouped ? <View style={styles.trailingPicker}>{picker}</View> : picker}
    </Container>
  )
}

function AndroidDateTimeField(props: DateTimeFieldProps) {
  const { formatDate, formatTime, variant } = props
  if (
    variant === "grouped" &&
    formatDate !== undefined &&
    formatTime !== undefined
  ) {
    return (
      <AndroidPillsField
        {...props}
        formatDate={formatDate}
        formatTime={formatTime}
      />
    )
  }
  return <AndroidChainedField {...props} />
}

function useDialogs({
  disabled = false,
  onOpen,
  onClose,
}: Pick<DateTimeFieldProps, "disabled" | "onOpen" | "onClose">) {
  const [step, setStep] = useState<AndroidStep>({ kind: "closed" })
  const isOpen = step.kind !== "closed"
  if (disabled && isOpen) setStep({ kind: "closed" })
  const sayOpen = useEffectEvent(() => onOpen?.())
  const sayClosed = useEffectEvent(() => onClose?.())
  useEffect(() => {
    if (!isOpen) return
    sayOpen()
    return () => sayClosed()
  }, [isOpen])
  return [step, setStep] as const
}

function AndroidPillsField({
  label,
  value,
  zone,
  formatDate,
  formatTime,
  onChange,
  onOpen,
  onClose,
  error,
  disabled = false,
  testID,
  style,
}: DateTimeFieldProps & {
  formatDate: (value: Date) => string
  formatTime: (value: Date) => string
}) {
  const [step, setStep] = useDialogs({ disabled, onOpen, onClose })
  const pills = [
    { part: "date", text: formatDate(value), opens: "date-only" },
    { part: "time", text: formatTime(value), opens: "time-only" },
  ] as const
  return (
    <GroupedRow
      label={label}
      error={error}
      disabled={disabled}
      testID={testID}
      style={style}
    >
      <View style={[styles.trailing, styles.pills]}>
        {pills.map((pill) => (
          <TonalPill
            key={pill.part}
            testID={derived(testID, pill.part)}
            text={pill.text}
            accessibilityLabel={`${label}, ${pill.text}`}
            error={error}
            disabled={disabled}
            onPress={() => {
              dismissKeyboard()
              setStep({ kind: pill.opens })
            }}
          />
        ))}
      </View>
      <AndroidDialogs
        step={step}
        setStep={setStep}
        value={value}
        zone={zone}
        onChange={onChange}
      />
    </GroupedRow>
  )
}

function TonalPill({
  text,
  accessibilityLabel,
  error,
  disabled,
  onPress,
  testID,
}: {
  text: string
  accessibilityLabel: string
  error?: string | null | undefined
  disabled: boolean
  onPress: () => void
  testID?: string | undefined
}) {
  const theme = useTheme()
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={fieldErrorHint(error)}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={PillHitSlop}
      android_ripple={
        disabled ? undefined : { color: theme.ripple, foreground: true }
      }
      style={[
        styles.pill,
        {
          backgroundColor: error ? theme.errorSurface : theme.backgroundElement,
        },
      ]}
    >
      <ThemedText
        type="label"
        style={{ color: error ? theme.onErrorSurface : theme.text }}
      >
        {text}
      </ThemedText>
    </Pressable>
  )
}

const derived = (testID: string | undefined, suffix: string) =>
  testID === undefined ? undefined : `${testID}-${suffix}`

function AndroidChainedField({
  label,
  value,
  zone,
  formatValue,
  onChange,
  onOpen,
  onClose,
  error,
  disabled = false,
  variant = "boxed",
  testID,
  style,
}: DateTimeFieldProps) {
  const grouped = variant === "grouped"
  const [step, setStep] = useDialogs({ disabled, onOpen, onClose })
  const box = useFieldBoxStyle(
    { focused: false, error: Boolean(error) },
    variant,
  )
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
        onPress={() => {
          dismissKeyboard()
          setStep({ kind: "date" })
        }}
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
      <AndroidDialogs
        step={step}
        setStep={setStep}
        value={value}
        zone={zone}
        onChange={onChange}
      />
    </Container>
  )
}

function AndroidDialogs({
  step,
  setStep,
  value,
  zone,
  onChange,
}: {
  step: AndroidStep
  setStep: (step: AndroidStep) => void
  value: Date
  zone: string
  onChange: (value: Date) => void
}) {
  const uses24HourClock = useUses24HourClock()
  const themeVariant = useThemeVariant()
  const close = () => setStep({ kind: "closed" })
  const commit = onPicked((date) => {
    close()
    if (isPickedDate(date)) onChange(fromZonedTime(date, zone))
  })
  const commitDay = onPicked((day) => {
    close()
    if (isPickedDate(day)) onChange(onPickedDay(value, day, zone))
  })
  const is24Hour = uses24HourClock !== null ? { is24Hour: uses24HourClock } : {}
  if (step.kind === "date-only") {
    return (
      <DateTimePicker
        key="date-only"
        mode="date"
        presentation="dialog"
        themeVariant={themeVariant}
        value={toZonedTime(value, zone)}
        onValueChange={commitDay}
        onDismiss={close}
      />
    )
  }
  if (step.kind === "time-only") {
    return (
      <DateTimePicker
        key="time-only"
        mode="time"
        presentation="dialog"
        themeVariant={themeVariant}
        value={toZonedTime(value, zone)}
        {...is24Hour}
        onValueChange={commit}
        onDismiss={close}
      />
    )
  }
  if (step.kind === "date") {
    return (
      <DateTimePicker
        key="date"
        mode="date"
        presentation="dialog"
        themeVariant={themeVariant}
        value={toZonedTime(value, zone)}
        onValueChange={onPicked((day) =>
          setStep(
            isPickedDate(day)
              ? { kind: "time", pending: day }
              : { kind: "closed" },
          ),
        )}
        onDismiss={close}
      />
    )
  }
  if (step.kind === "time") {
    return (
      <DateTimePicker
        key="time"
        mode="time"
        presentation="dialog"
        themeVariant={themeVariant}
        value={step.pending}
        {...is24Hour}
        onValueChange={commit}
        onDismiss={close}
      />
    )
  }
  return null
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
    justifyContent: "space-between",
    columnGap: Spacing.three,
    rowGap: Spacing.two,
  },
  groupedLabel: { flexShrink: 1 },
  trailing: { flexGrow: 1, alignItems: "flex-end" },
  // The picker's Host hugs its pills, so it keeps its width and the row wraps
  // it under the label rather than squeezing it.
  trailingPicker: { flexGrow: 1, flexShrink: 0, alignItems: "flex-end" },
  trailingText: { textAlign: "right" },
  pills: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "flex-end",
    gap: Spacing.two,
  },
  pill: {
    minHeight: PillHeight,
    paddingHorizontal: Spacing.twoHalf,
    borderRadius: Radii.medium,
    justifyContent: "center",
    overflow: "hidden",
  },
})
