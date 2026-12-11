import { contrastFloorRatio, contrastRatio } from "@/theme/contrast"
import {
  type EventAppearanceScheme,
  resolveEventAppearance,
} from "@/theme/event-appearance"

// A task's check ring and an exam's glyph take their class color, the app's
// per-class key. A ring is a control boundary, so it needs 3:1 against the
// card it sits on (WCAG 1.4.11): a pale pastel on a white card or a near-black
// on the dark card falls back to the theme outline (or, in `readableClassAccent`,
// keeps the class's OKLCH hue by stepping to its accessible `accent` tone).
// Event colors are validated #RRGGBB; anything else falls back.

const OPAQUE_HEX = /^#[0-9a-f]{6}$/iu

export function readableClassTint(
  color: string,
  surface: string,
  fallback: string,
): string {
  if (!OPAQUE_HEX.test(color) || !OPAQUE_HEX.test(surface)) return fallback
  return contrastRatio(color, surface) >= contrastFloorRatio.ui
    ? color
    : fallback
}

/**
 * Hue-preserving class tint for task check rings and exam graduation caps:
 * keeps the exact class hex when it already meets 3:1 against the card, and
 * otherwise resolves its accessible OKLCH accent (same hue, guaranteed >= 3:1)
 * instead of collapsing pastel classes to dull grey.
 */
export function readableClassAccent(
  color: string,
  scheme: EventAppearanceScheme,
  surface: string,
  fallback: string,
): string {
  if (!OPAQUE_HEX.test(color) || !OPAQUE_HEX.test(surface)) return fallback
  if (contrastRatio(color, surface) >= contrastFloorRatio.ui) return color
  const { accent } = resolveEventAppearance({
    color,
    scheme,
    increasedContrast: false,
  })
  return contrastRatio(accent, surface) >= contrastFloorRatio.ui
    ? accent
    : fallback
}
