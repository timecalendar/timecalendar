import * as SystemUI from "expo-system-ui"
import { useEffect } from "react"
import {
  Appearance,
  useColorScheme as useDeviceColorScheme,
} from "react-native"

import { useThemePreference } from "@/features/settings/prefs"

// The single color-scheme seam (C1): both useTheme and the root _layout read
// the scheme through here, so the Settings theme override is resolved in one
// place. A stored "light"/"dark" preference wins; "system" falls through to the
// device scheme. The return type stays ColorSchemeName ("light" | "dark" |
// "unspecified" | null) so useTheme's `unspecified → light` mapping and
// buildNavTheme are untouched — the C1 promise (design D4).
//
// The infra→feature import (this seam reads @/features/settings) is the
// deliberate, recorded edge: preferences are the Settings feature's domain, and
// the graph stays a clean DAG (ADR 009 / design D8).
export function useColorScheme() {
  const deviceScheme = useDeviceColorScheme()
  const { preference } = useThemePreference()
  if (preference === "light" || preference === "dark") {
    return preference
  }
  return deviceScheme
}

// Pushes the Settings override down to the native layer (G3-M13). The JS
// theme alone leaves every native surface on the OS scheme: the iOS tab bar,
// header blurs, search bar, alerts, keyboard and date picker, and the Android
// window behind the navigation bar. Appearance.setColorScheme overrides the
// app's native interface style ("auto" hands it back to the OS); the root
// window background follows the resolved theme so no OS-colored edge shows
// through. Mounted once, by the root layout.
export function useNativeColorSchemeSync(background: string): void {
  const { preference } = useThemePreference()
  useEffect(() => {
    Appearance.setColorScheme(
      preference === "light" || preference === "dark" ? preference : "auto",
    )
  }, [preference])
  useEffect(() => {
    void SystemUI.setBackgroundColorAsync(background).catch(() => {})
  }, [background])
}
