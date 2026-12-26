import { Stack } from "expo-router"

import { buildCompactRootScreenOptions, pageRoute } from "@/components/chrome"
import { useColorScheme } from "@/hooks/use-color-scheme"
import { Colors } from "@/theme"

import { FormSheetProvider, useIsSheetLocked } from "./form-sheet"

/** The form of an event and its page "Personnaliser", in the one sheet of the root Stack. */
export function PersonalEventFormLayout() {
  const colorScheme = useColorScheme()
  return (
    <FormSheetProvider>
      <SheetLock />
      <Stack
        screenOptions={{
          ...pageRoute(),
          ...buildCompactRootScreenOptions(
            Colors[colorScheme === "dark" ? "dark" : "light"],
          ),
          title: "",
        }}
      />
    </FormSheetProvider>
  )
}

/**
 * Outside the Stack of the form, these options are those of the sheet itself. The form
 * locks only its own page, and a swipe down would still take the whole sheet away.
 */
function SheetLock() {
  const isLocked = useIsSheetLocked()
  return <Stack.Screen options={{ gestureEnabled: !isLocked }} />
}
