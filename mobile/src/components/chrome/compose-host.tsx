import {
  Host as ComposeHost,
  type HostProps as ComposeHostProps,
} from "@expo/ui/jetpack-compose"
import { useContext } from "react"
import { SafeAreaInsetsContext } from "react-native-safe-area-context"

import { useColorScheme } from "@/hooks/use-color-scheme"
import { useTheme } from "@/theme"

export function useResolvedScheme(): "light" | "dark" {
  return useColorScheme() === "dark" ? "dark" : "light"
}

// Android draws edge-to-edge: bottom-anchored native content must clear the
// gesture/navigation bar itself. Read through the context (not
// useSafeAreaInsets) so a tree rendered without a SafeAreaProvider — isolated
// tests, galleries — degrades to 0 instead of throwing.
export function useBottomSystemInset(): number {
  return useContext(SafeAreaInsetsContext)?.bottom ?? 0
}

export function SeededComposeHost({
  children,
  ...props
}: Pick<
  ComposeHostProps,
  | "children"
  | "colorOverrides"
  | "ignoreSafeAreaKeyboardInsets"
  | "matchContents"
  | "modifiers"
  | "style"
  | "useViewportSizeMeasurement"
>) {
  const colorScheme = useResolvedScheme()
  const theme = useTheme()
  return (
    <ComposeHost {...props} colorScheme={colorScheme} seedColor={theme.primary}>
      {children}
    </ComposeHost>
  )
}
