import type { ModifierConfig } from "@expo/ui/jetpack-compose/modifiers"

/**
 * The least room around a dialog, in dp, beside and above it. Not `padding`: Compose
 * counts padding as the dialog itself, so a tap there would not close it. Registered
 * by the local Android module in modules/compose-semantics, as Expo UI has no
 * modifier for a greatest height.
 */
export function composeOuterMargin(
  horizontal: number,
  vertical: number,
): ModifierConfig {
  return { $type: "timecalendarOuterMargin", horizontal, vertical }
}
