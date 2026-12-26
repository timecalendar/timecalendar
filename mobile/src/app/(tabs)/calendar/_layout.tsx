import { Stack } from "expo-router"

import { buildCompactRootScreenOptions } from "@/components/chrome"
import { CalendarTab } from "@/features/calendar/ui"
import { useColorScheme } from "@/hooks/use-color-scheme"
import { Colors } from "@/theme"

// Nested Stack under the Calendar tab so the OS draws a real navigation bar —
// transparent with Liquid Glass / blur on iOS (matching the root & onboarding
// stacks so CalendarScreen pads by `useHeaderOverlapInset()` consistently on
// both iOS 26 and earlier iOS versions) and an opaque themed M3 bar on Android.
// The calendar screen sets the month title + the view-menu / Today / Add header
// actions via its own <Stack.Screen options>.
export default function CalendarStackLayout() {
  const colorScheme = useColorScheme()
  const screenOptions = buildCompactRootScreenOptions(
    Colors[colorScheme === "dark" ? "dark" : "light"],
  )
  return (
    <CalendarTab>
      <Stack screenOptions={screenOptions} />
    </CalendarTab>
  )
}
