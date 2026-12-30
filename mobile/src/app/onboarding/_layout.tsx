import { Stack } from "expo-router"

import { buildCompactRootScreenOptions, pageRoute } from "@/components/chrome"
import {
  ImportDraftProvider,
  useMarkFirstLaunchOnboardingHandledOnLeave,
} from "@/features/onboarding"
import { SchoolSelectionPersistenceProvider } from "@/features/school-selection"
import { useColorScheme } from "@/hooks/use-color-scheme"
import { Colors } from "@/theme"

// The nested onboarding stack: welcome (index) → school → institution-name →
// programme → connect → import, with qr-scan, ical-url, repair-link and the
// off-path groups step as siblings. A thin route layout (no colocated test — route-structure
// rule).
//
// The import-draft provider is mounted HERE, once, so it wraps every route in
// the Stack — including the qr-scan and ical-url siblings, which is what lets a
// failed import switch between them without losing the institution/programme the
// student entered. Mounting it on the layout is also what gives the draft its
// lifetime for free (ADR 047): the provider unmounts with the Stack, so leaving
// the journey clears the draft and a restart cannot restore it.
//
// Leaving the Stack by any path also records first-launch onboarding as handled,
// so the tabs gate never pushes it again (G3-C1).
//
// Every step is a pushed page (pageRoute) over the compact transparent chrome.
// The two pickers — the school list and the export-guide providers — take the
// iOS large title, as a native Settings-style list does; the form steps stay
// compact so the keyboard never fights a collapsing title. Welcome keeps a
// real, title-less native bar that carries only its Skip action, with no Back
// glyph: it is the journey's first page. The school picker owns its own
// dismiss affordance when the journey is opened straight from Calendar
// management or Home (it is then the Stack's first screen).
const largeTitlePicker = pageRoute({ largeTitle: true })
export default function OnboardingLayout() {
  useMarkFirstLaunchOnboardingHandledOnLeave()
  const colorScheme = useColorScheme()
  const screenOptions = {
    ...pageRoute(),
    ...buildCompactRootScreenOptions(
      Colors[colorScheme === "dark" ? "dark" : "light"],
    ),
  }

  return (
    <SchoolSelectionPersistenceProvider>
      <ImportDraftProvider>
        <Stack screenOptions={screenOptions}>
          <Stack.Screen
            name="index"
            options={{ title: "", headerBackVisible: false }}
          />
          <Stack.Screen name="school" options={largeTitlePicker} />
          <Stack.Screen name="institution-name" />
          <Stack.Screen name="programme" />
          <Stack.Screen name="connect" />
          <Stack.Screen
            name="export-guide/providers"
            options={largeTitlePicker}
          />
          <Stack.Screen name="export-guide/[pageIndex]" />
          <Stack.Screen name="import" />
          <Stack.Screen name="qr-scan" />
          <Stack.Screen name="ical-url" />
          <Stack.Screen name="repair-link" />
          <Stack.Screen name="groups" />
        </Stack>
      </ImportDraftProvider>
    </SchoolSelectionPersistenceProvider>
  )
}
