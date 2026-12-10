import { Colors } from "@/theme/tokens"

/**
 * iOS Settings-style icon tile tones (Settings hub, decision 4B). iOS paints
 * each grouped-list icon on a distinctly colored rounded tile; Android stays
 * pure Material 3 (unboxed onSurfaceVariant symbols) and ignores tones.
 *
 * Light values are the iOS system colors; dark values are their iOS dark-mode
 * variants, so tiles keep reading as tiles on the black grouped background.
 * The white glyph is decorative (accessibilityHidden) — the row label carries
 * the meaning — so the glyph/tile pair is not a WCAG text pair.
 */
export const IconTileTones = {
  light: {
    brand: Colors.light.primaryStrong,
    orange: "#FF9500",
    indigo: "#5856D6",
    teal: "#30B0C7",
    gray: "#8E8E93",
    purple: "#AF52DE",
    blue: "#007AFF",
    red: "#FF3B30",
    green: "#34C759",
  },
  dark: {
    brand: Colors.dark.primaryStrong,
    orange: "#FF9F0A",
    indigo: "#5E5CE6",
    teal: "#40CBE0",
    gray: "#98989D",
    purple: "#BF5AF2",
    blue: "#0A84FF",
    red: "#FF453A",
    green: "#30D158",
  },
} as const

export type IconTileTone = keyof typeof IconTileTones.light

/** Glyph color drawn on every tile. */
export const IconTileGlyph = "#ffffff"

/**
 * The unread-count badge on iOS rows: the destructive token as the capsule,
 * with an on-color that clears WCAG AA in both schemes (white on #B3261E is
 * 6.5:1; M3 onError #690005 on #FFB4AB is 9.9:1).
 */
export const CountBadgeColors = {
  light: { background: Colors.light.destructive, foreground: "#ffffff" },
  dark: { background: Colors.dark.destructive, foreground: "#690005" },
} as const
