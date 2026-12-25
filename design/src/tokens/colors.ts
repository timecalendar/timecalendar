import type { SchemeColors } from "./types"

// TimeCalendar's crimson brand (#F0365A, the flat 2026 app icon) over an
// editorial, Notion / Cron-like neutral ramp: warm off-white paper in light
// mode, a quiet graphite in dark mode. The interactive accent is a deeper
// crimson (#C81E42) in light mode so white button labels clear WCAG AA (5.64:1;
// #F0365A is 3.90:1 on white), and one step lighter in dark mode, where it keeps
// its white labels (4.62:1) and still stands out from a raised surface (3.51:1).
// As text it is too dark there: text takes `accent.fg`.
// theme.contrast.test.ts checks every pairing below.

const BRAND = "#F0365A"

export const lightColors: SchemeColors = {
  bg: {
    canvas: "#FBFBFA",
    surface: "#FFFFFF",
    raised: "#FFFFFF",
    sunken: "#F3F3F1",
    quiet: "#F3F3F1",
    menu: "#FFFFFF",
    overlay: "rgba(25, 23, 20, 0.42)",
  },
  fg: {
    default: "#1C1B19",
    muted: "#55534E",
    subtle: "#64625D",
    disabled: "#6D6B66",
    onAccent: "#FFFFFF",
    inverse: "#FFFFFF",
  },
  border: {
    subtle: "#EDEDEA",
    default: "#E3E2DE",
    strong: "#C9C7C1",
    control: "#C9C7C1",
    focus: "#C81E42",
  },
  accent: {
    brand: BRAND,
    default: "#C81E42",
    hover: "#AE1838",
    active: "#91132E",
    subtle: "#FCE7EC",
    fg: "#A81635",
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
    quiet: "#313137",
    menu: "#29292E",
    overlay: "rgba(0, 0, 0, 0.66)",
  },
  fg: {
    default: "#EDEDEC",
    muted: "#ABAAA6",
    subtle: "#9A9995",
    disabled: "#8C8B87",
    onAccent: "#FFFFFF",
    inverse: "#141416",
  },
  border: {
    subtle: "#232327",
    default: "#2D2D32",
    strong: "#46464D",
    control: "#73737C",
    focus: "#FF8FA4",
  },
  accent: {
    brand: "#FF4468",
    default: "#DB2F53",
    hover: "#C81E42",
    active: "#AE1838",
    subtle: "#3A151F",
    fg: "#FF8FA4",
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
      // As in light: the ground of a white label.
      solid: "#D92D20",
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
    nowLine: "#FF4468",
  },
  elevation: {
    none: "none",
    sm: "0 1px 3px rgba(0, 0, 0, 0.45)",
    md: "0 4px 12px rgba(0, 0, 0, 0.55)",
    lg: "0 12px 28px rgba(0, 0, 0, 0.55)",
    overlay: "0 16px 40px rgba(0, 0, 0, 0.6), 0 0 0 1px #2D2D32",
  },
}
