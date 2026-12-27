import { NativeTabs as ExpoNativeTabs } from "expo-router/native-tabs"
import type { ComponentProps } from "react"

import { useTheme } from "@/theme"

// The single import site for `expo-router/unstable-native-tabs` (alpha — "API is
// subject to change"). The lint boundary (see oxlint.config.mts, chrome-boundary)
// forbids importing it anywhere outside src/components/chrome/, so when the alpha
// API churns the blast radius is this file.
//
// `NativeTabs` is themed here: the tint comes from `@/theme`, so app-tabs.tsx
// stops reaching into the raw Colors map. Caller-supplied props win (spread
// last). The `.Trigger` compound parts are re-attached so consumers use
// `NativeTabs.Trigger` / `.Trigger.Label` / `.Trigger.Icon` as before.
//
// Only the tint of the selected tab is set. `backgroundColor` is DELIBERATELY
// omitted so the OS keeps the native iOS 26 Liquid Glass material: an opaque hex
// feeds `UITabBarAppearance.standardAppearance.tabBarBackgroundColor` (verified via
// expo-router appearance.ios.js), which overrides the glass with a solid band the
// moment scroll content passes under the bar. The unselected icon and label colors
// are omitted for the same reason: the bar derives them from the glass (vibrancy).
// Android hides this bar and draws FloatingTabsHost's.

function ThemedNativeTabs(props: ComponentProps<typeof ExpoNativeTabs>) {
  const colors = useTheme()

  return <ExpoNativeTabs tintColor={colors.primary} {...props} />
}

export const NativeTabs = Object.assign(ThemedNativeTabs, {
  Trigger: ExpoNativeTabs.Trigger,
})
