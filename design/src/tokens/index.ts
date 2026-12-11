import { darkColors, lightColors } from "./colors"
import type { DesignTokens } from "./types"

export type * from "./types"
export { darkColors, lightColors } from "./colors"

const px = (size: number) => `${size / 16}rem`

export const designTokens: DesignTokens = {
  color: { light: lightColors, dark: darkColors },
  font: {
    sans: '"Plus Jakarta Sans Variable", "Plus Jakarta Sans", system-ui, -apple-system, "Segoe UI", sans-serif',
    mono: '"DM Mono", ui-monospace, "SF Mono", monospace',
  },
  type: {
    display: {
      fontSize: px(48),
      lineHeight: 1.08,
      fontWeight: 800,
      letterSpacing: "-0.03em",
    },
    h1: {
      fontSize: px(36),
      lineHeight: 1.12,
      fontWeight: 800,
      letterSpacing: "-0.025em",
    },
    h2: {
      fontSize: px(28),
      lineHeight: 1.2,
      fontWeight: 750,
      letterSpacing: "-0.02em",
    },
    h3: {
      fontSize: px(20),
      lineHeight: 1.3,
      fontWeight: 700,
      letterSpacing: "-0.01em",
    },
    title: { fontSize: px(17), lineHeight: 1.35, fontWeight: 700 },
    body: { fontSize: px(16), lineHeight: 1.6, fontWeight: 400 },
    bodySm: { fontSize: px(14), lineHeight: 1.55, fontWeight: 400 },
    label: { fontSize: px(14), lineHeight: 1.4, fontWeight: 600 },
    caption: { fontSize: px(12), lineHeight: 1.4, fontWeight: 500 },
    code: {
      fontSize: px(13),
      lineHeight: 1.5,
      fontWeight: 400,
      fontFamily: "mono",
    },
  },
  space: { unit: 4 },
  radius: { none: 0, sm: 6, md: 10, lg: 14, xl: 20, full: 999 },
  motion: {
    duration: { fast: 120, base: 180, slow: 280 },
    easing: {
      standard: "cubic-bezier(0.2, 0, 0, 1)",
      emphasized: "cubic-bezier(0.34, 1.3, 0.64, 1)",
      exit: "cubic-bezier(0.4, 0, 1, 1)",
    },
  },
  focusRing: { width: 2, offset: 2 },
  control: { height: { sm: 32, md: 40, lg: 48 } },
}
