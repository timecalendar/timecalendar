import type { ComponentProps } from "react"
import { Platform } from "react-native"

import { IosDateTimePicker } from "./date-time-picker-ios"
import { ExpoDateTimePicker } from "./expo-ui"

export type DateTimePickerProps = ComponentProps<typeof ExpoDateTimePicker> & {
  alignment?: "leading" | "trailing"
  accessibilityLabel?: string
}

// Takes and reports device-local Dates on both platforms, with events that
// describe the reported Date. The Android date dialog speaks UTC days, and
// `@expo/ui` converts them itself, keeping the value's time of day: do not
// convert again here (android-date-dialog.test.tsx goes through its code).
//
// On iOS, `alignment` and `accessibilityLabel` opt into the composed SwiftUI
// picker, which can hug the leading or the trailing edge (a grouped form row)
// and carry a name; Android ignores them.
export function DateTimePicker(pickerProps: DateTimePickerProps) {
  const { alignment, accessibilityLabel, ...props } = pickerProps
  if (
    Platform.OS === "ios" &&
    (alignment !== undefined || accessibilityLabel !== undefined)
  )
    return <IosDateTimePicker {...pickerProps} />
  return <ExpoDateTimePicker {...props} />
}
