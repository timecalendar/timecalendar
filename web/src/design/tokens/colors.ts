import type { SchemeColors } from "./types"

// TimeCalendar's rose-crimson brand (#E91E63, the app icon and mobile `primary`)
// over an editorial, Notion / Cron-like neutral ramp: warm off-white paper in
// light mode, a quiet graphite in dark mode. The interactive accent is a deeper
// rose in light mode so white button labels clear WCAG AA (#E91E63 is 4.35:1 on
// white), and a lighter rose with dark labels in dark mode.
// theme.contrast.test.ts checks every text pairing below.

const BRAND = "#E91E63"

export const lightColors: SchemeColors = {
  bg: {
    canvas: "#FBFBFA",
    surface: "#FFFFFF",
    raised: "#FFFFFF",
    sunken: "#F3F3F1",
    overlay: "rgba(25, 23, 20, 0.42)",
  },
  fg: {
    default: "#1C1B19",
    muted: "#55534E",
    subtle: "#64625D",
    onAccent: "#FFFFFF",
    inverse: "#FFFFFF",
  },
  border: {
    subtle: "#EDEDEA",
    default: "#E3E2DE",
    strong: "#C9C7C1",
    focus: "#C2185B",
  },
  accent: {
    brand: BRAND,
    default: "#C2185B",
    hover: "#AD1457",
    active: "#880E4F",
    subtle: "#FCE7EF",
    fg: "#A3124F",
  },
  feedback: {
    success: {
      fg: "#17663A",
      bg: "#E6F4EA",
      border: "#B5DEC2",
      solid: "#2E9E57",
    },
    warning: {
      fg: "#7A4A00",
      bg: "#FFF3DC",
      border: "#F2D39A",
      solid: "#E0A100",
    },
    danger: {
      fg: "#B42318",
      bg: "#FDECEA",
      border: "#F5C0BA",
      solid: "#D92D20",
    },
    info: {
      fg: "#1D5BC6",
      bg: "#E8F0FE",
      border: "#B9CFF8",
      solid: "#2E7CF6",
    },
  },
  calendar: {
    canvas: "#FFFFFF",
    chrome: "#FAFAF9",
    gridline: "#EDEDEA",
    nowLine: BRAND,
  },
  elevation: {
    none: "none",
    sm: "0 1px 2px rgba(28, 27, 25, 0.05), 0 4px 14px -6px rgba(28, 27, 25, 0.08)",
    md: "0 2px 4px rgba(28, 27, 25, 0.05), 0 12px 28px -10px rgba(28, 27, 25, 0.14)",
    lg: "0 12px 32px rgba(28, 27, 25, 0.12)",
    overlay:
      "0 24px 64px rgba(28, 27, 25, 0.18), 0 2px 6px rgba(28, 27, 25, 0.06)",
  },
}

export const darkColors: SchemeColors = {
  bg: {
    canvas: "#111113",
    surface: "#18181B",
    raised: "#202024",
    sunken: "#0B0B0D",
    overlay: "rgba(0, 0, 0, 0.66)",
  },
  fg: {
    default: "#EDEDEC",
    muted: "#ABAAA6",
    subtle: "#9A9995",
    onAccent: "#1A0610",
    inverse: "#141416",
  },
  border: {
    subtle: "#232327",
    default: "#2D2D32",
    strong: "#46464D",
    focus: "#FF85AD",
  },
  accent: {
    brand: "#FF4081",
    default: "#F2558A",
    hover: "#F4729E",
    active: "#E23D76",
    subtle: "#3B1726",
    fg: "#FF8FB4",
  },
  feedback: {
    success: {
      fg: "#6CD08E",
      bg: "#11291A",
      border: "#1F4D30",
      solid: "#3DBE6A",
    },
    warning: {
      fg: "#F2BE5C",
      bg: "#2D2210",
      border: "#5C4416",
      solid: "#E0A100",
    },
    danger: {
      fg: "#FF8F85",
      bg: "#341614",
      border: "#5E2420",
      solid: "#F04438",
    },
    info: {
      fg: "#8AB6FF",
      bg: "#0F2242",
      border: "#1E3E73",
      solid: "#2E7CF6",
    },
  },
  calendar: {
    canvas: "#0B0C0F",
    chrome: "#111216",
    gridline: "#1F2026",
    nowLine: "#FF4081",
  },
  elevation: {
    none: "none",
    sm: "inset 0 1px 0 rgba(255, 255, 255, 0.04), 0 8px 22px -10px rgba(0, 0, 0, 0.7), 0 1px 3px rgba(0, 0, 0, 0.45)",
    md: "inset 0 1px 0 rgba(255, 255, 255, 0.05), 0 12px 28px -10px rgba(0, 0, 0, 0.75), 0 2px 6px rgba(0, 0, 0, 0.5)",
    lg: "0 12px 32px rgba(0, 0, 0, 0.55)",
    overlay: "0 24px 64px rgba(0, 0, 0, 0.6), 0 0 0 1px #2D2D32",
  },
}
