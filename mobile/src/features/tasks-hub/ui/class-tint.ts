import { contrastFloorRatio, contrastRatio } from "@/theme/contrast"

// A task's check ring and an exam's glyph take their class color, the hub's
// per-class key. A ring is a control boundary, so it needs 3:1 against the
// card it sits on (WCAG 1.4.11): a pale pastel on a white card or a near-black
// on the dark card falls back to the theme outline, which is documented at 3:1
// on both cards. Event colors are validated #RRGGBB; anything else falls back.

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
