import { DatePicker, type DatePickerProps } from "@expo/ui/swift-ui"
import {
  datePickerStyle,
  disabled as disabledModifier,
  environment,
  frame,
  labelsHidden,
  type ModifierConfig,
  tint,
} from "@expo/ui/swift-ui/modifiers"

import { SwiftControlHost } from "@/components/chrome/swift-control-host"

import type { DateTimePickerProps } from "./date-time-picker"

const DISPLAYED_COMPONENTS = {
  date: ["date"],
  time: ["hourAndMinute"],
  datetime: ["date", "hourAndMinute"],
} as const satisfies Record<
  NonNullable<DateTimePickerProps["mode"]>,
  DatePickerProps["displayedComponents"]
>

function pickerStyle(display: DateTimePickerProps["display"]) {
  switch (display) {
    case "spinner":
      return "wheel"
    case "compact":
      return "compact"
    case "inline":
      return "graphical"
    default:
      return "automatic"
  }
}

// Every field is passed explicitly (possibly undefined) from the caller's
// destructured props, so the optional keys must accept `undefined` under
// exactOptionalPropertyTypes.
type ModifierProps = {
  [K in keyof PickedModifierProps]?: PickedModifierProps[K] | undefined
}

type PickedModifierProps = Pick<
  DateTimePickerProps,
  | "display"
  | "accentColor"
  | "disabled"
  | "locale"
  | "themeVariant"
  | "timeZoneName"
  | "alignment"
  | "accessibilityLabel"
>

// A trailing picker sizes its Host to the pills on both axes, so Yoga gets
// their real width and can place them at the row's end; an unmeasured width
// would put the Host at the trailing edge with the pills spilling past it.
// A leading picker fills its row and SwiftUI holds the pills at the start.
function pickerModifiers({
  display,
  accentColor,
  disabled,
  locale,
  themeVariant,
  timeZoneName,
  alignment,
  accessibilityLabel,
}: ModifierProps): ModifierConfig[] {
  const modifiers: ModifierConfig[] = [datePickerStyle(pickerStyle(display))]
  if (accentColor) modifiers.push(tint(accentColor))
  if (disabled !== undefined) modifiers.push(disabledModifier(disabled))
  if (locale) modifiers.push(environment("locale", locale))
  if (themeVariant) modifiers.push(environment("colorScheme", themeVariant))
  if (timeZoneName) modifiers.push(environment("timeZone", timeZoneName))
  if (alignment === "leading")
    modifiers.push(frame({ maxWidth: Infinity, alignment }))
  if (accessibilityLabel !== undefined) modifiers.push(labelsHidden())
  return modifiers
}

// The community component's iOS path, composed here so it can take an
// alignment and a name. Keep the prop mapping in step with
// @expo/ui/src/community/datetime-picker/DateTimePicker.tsx.
export function IosDateTimePicker({
  value,
  onChange,
  onValueChange,
  mode = "date",
  minimumDate,
  maximumDate,
  display,
  testID,
  style,
  accentColor,
  disabled,
  locale,
  themeVariant,
  timeZoneName,
  alignment,
  accessibilityLabel,
}: DateTimePickerProps) {
  const hugs = alignment === "trailing"
  const modifiers = pickerModifiers({
    display,
    accentColor,
    disabled,
    locale,
    themeVariant,
    timeZoneName,
    alignment,
    accessibilityLabel,
  })

  const onDateChange = (date: Date) => {
    const nativeEvent = {
      timestamp: date.getTime(),
      utcOffset: -date.getTimezoneOffset(),
    }
    if (onValueChange) onValueChange({ nativeEvent }, date)
    else onChange?.({ type: "set", nativeEvent }, date)
  }

  return (
    <SwiftControlHost
      matchContents={hugs ? true : { vertical: true }}
      {...(hugs ? { alignment } : {})}
      style={style}
    >
      <DatePicker
        selection={value}
        displayedComponents={[...DISPLAYED_COMPONENTS[mode]]}
        {...(minimumDate || maximumDate
          ? {
              range: {
                ...(minimumDate ? { start: minimumDate } : {}),
                ...(maximumDate ? { end: maximumDate } : {}),
              },
            }
          : {})}
        {...(accessibilityLabel !== undefined
          ? { title: accessibilityLabel }
          : {})}
        {...(testID !== undefined ? { testID } : {})}
        onDateChange={onDateChange}
        modifiers={modifiers}
      />
    </SwiftControlHost>
  )
}
