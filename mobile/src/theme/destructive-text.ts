import { Platform } from "react-native"

import { useTheme } from "@/theme/use-theme"

/**
 * The color of the label and the icon of an action that deletes or loses something,
 * in what the app draws itself. Android keeps the red of its theme.
 *
 * Not for a sentence that reports an error (`error`), nor for a state such as a late
 * task or a cancelled class (`destructive`). The menus, alerts and action sheets of
 * the system have their own red.
 */
export function useDestructiveTextColor() {
  const theme = useTheme()
  return Platform.OS === "ios" ? theme.destructiveAction : theme.destructive
}
