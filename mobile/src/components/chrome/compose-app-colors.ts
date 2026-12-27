import type {
  Host as ComposeHost,
  OutlinedTextField,
} from "@expo/ui/jetpack-compose"
import type { ComponentProps } from "react"

import { useResolvedScheme } from "@/components/chrome/compose-host"
import { Colors, useTheme } from "@/theme"
import { composite } from "@/theme/contrast"

type ColorRoles = NonNullable<
  ComponentProps<typeof ComposeHost>["colorOverrides"]
>
type FieldColors = Pick<
  ComponentProps<typeof OutlinedTextField>,
  "colors" | "textSelectionColors"
>

function dialogRolesOf(scheme: "light" | "dark") {
  const theme = Colors[scheme]
  const ground = scheme === "light" ? theme.background : theme.backgroundElement
  return {
    primary: theme.actionText,
    onSurface: theme.text,
    onSurfaceVariant: theme.textSecondary,
    surfaceContainerHigh: ground,
    secondaryContainer: composite(theme.primarySoft, ground) as `#${string}`,
    // The pink of an action that stands on that tint.
    onSecondaryContainer: theme.onPrimarySoft,
    // Material draws the outline of a button with it. A divider takes `separator`.
    outlineVariant: theme.outline,
    error: theme.error,
  } satisfies ColorRoles
}

const dialogRoles = {
  light: dialogRolesOf("light"),
  dark: dialogRolesOf("dark"),
}

/**
 * The tokens of the app in the roles that a Material dialog draws, for the
 * `colorOverrides` of its host. The palette grown from the brand color makes the whole
 * dialog pink, where a tint behind one row is lost.
 */
export function useDialogColorRoles() {
  return dialogRoles[useResolvedScheme()]
}

/** The same for an outlined text field, wherever it is drawn. */
export function useOutlinedFieldColors(): FieldColors {
  const theme = useTheme()
  return {
    colors: {
      unfocusedIndicatorColor: theme.outline,
      // The brand pink around a field looks like an error.
      focusedIndicatorColor: theme.text,
      // Left alone, Material draws these in tints of its own, a warm black and a brown.
      unfocusedTextColor: theme.text,
      focusedTextColor: theme.text,
      errorTextColor: theme.text,
      unfocusedLabelColor: theme.textSecondary,
      focusedLabelColor: theme.text,
      cursorColor: theme.primary,
    },
    // The highlight follows the handle, lighter.
    textSelectionColors: { handleColor: theme.primary },
  }
}
