import { describe, expect, it } from "vitest"
import { AA_NON_TEXT, AA_TEXT, contrastRatio, parseHex } from "./color/contrast"
import { markOn } from "./components/ColorSwatches/markOn"
import { EventCanvas, resolveEventAppearance } from "./color/eventAppearance"
import { designTokens } from "./tokens"
import type { Scheme, SchemeColors } from "./tokens/types"

type Pair = { name: string; fg: string; bg: string; min: number }

const schemes: Scheme[] = ["light", "dark"]

// `bg.overlay` is the translucent dialog scrim, never a ground for text.
const grounds = (colors: SchemeColors) =>
  Object.entries(colors.bg).filter(([name]) => name !== "overlay")

const textGrounds = (colors: SchemeColors) =>
  grounds(colors).filter(([name]) => name !== "sunken")

const neutralPairs = (colors: SchemeColors): Pair[] => [
  ...(["default", "muted", "subtle"] as const).flatMap((level) =>
    grounds(colors).map(([ground, bg]) => ({
      name: `fg.${level} on bg.${ground}`,
      fg: colors.fg[level],
      bg,
      min: AA_TEXT,
    })),
  ),
  // Where a disabled button lies, and the grounds that it has itself.
  ...Object.entries({
    canvas: colors.bg.canvas,
    surface: colors.bg.surface,
    raised: colors.bg.raised,
    sunken: colors.bg.sunken,
    warning: colors.feedback.warning.bg,
    danger: colors.feedback.danger.bg,
    accent: colors.accent.subtle,
  }).map(([ground, bg]) => ({
    name: `fg.disabled on ${ground}`,
    fg: colors.fg.disabled,
    bg,
    min: AA_TEXT,
  })),
  {
    name: "fg.inverse on fg.default",
    fg: colors.fg.inverse,
    bg: colors.fg.default,
    min: AA_TEXT,
  },
  ...grounds(colors).map(([ground, bg]) => ({
    name: `border.focus on bg.${ground}`,
    fg: colors.border.focus,
    bg,
    min: AA_NON_TEXT,
  })),
]

const accentPairs = (colors: SchemeColors): Pair[] => [
  ...(["default", "hover", "active"] as const).map((state) => ({
    name: `fg.onAccent on accent.${state}`,
    fg: colors.fg.onAccent,
    bg: colors.accent[state],
    min: AA_TEXT,
  })),
  ...textGrounds(colors).map(([ground, bg]) => ({
    name: `accent.fg on bg.${ground}`,
    fg: colors.accent.fg,
    bg,
    min: AA_TEXT,
  })),
  {
    name: "accent.fg on accent.subtle",
    fg: colors.accent.fg,
    bg: colors.accent.subtle,
    min: AA_TEXT,
  },
  // Selected chips and soft buttons put every text level on accent.subtle.
  ...(["default", "muted", "subtle"] as const).map((level) => ({
    name: `fg.${level} on accent.subtle`,
    fg: colors.fg[level],
    bg: colors.accent.subtle,
    min: AA_TEXT,
  })),
  // A shape: the ground of a button, a checked box, the ring of today.
  ...(["canvas", "surface", "raised"] as const).map((ground) => ({
    name: `accent.default on bg.${ground}`,
    fg: colors.accent.default,
    bg: colors.bg[ground],
    min: AA_NON_TEXT,
  })),
  {
    name: "calendar.nowLine on calendar.canvas",
    fg: colors.calendar.nowLine,
    bg: colors.calendar.canvas,
    min: AA_NON_TEXT,
  },
]

const feedbackPairs = (colors: SchemeColors): Pair[] => [
  {
    name: "fg.onAccent on feedback.danger.solid",
    fg: colors.fg.onAccent,
    bg: colors.feedback.danger.solid,
    min: AA_TEXT,
  },
  ...Object.entries(colors.feedback).flatMap(([tone, ramp]) => [
    {
      name: `feedback.${tone}.fg on feedback.${tone}.bg`,
      fg: ramp.fg,
      bg: ramp.bg,
      min: AA_TEXT,
    },
    {
      name: `fg.inverse on feedback.${tone}.fg`,
      fg: colors.fg.inverse,
      bg: ramp.fg,
      min: AA_TEXT,
    },
    ...textGrounds(colors).map(([ground, bg]) => ({
      name: `feedback.${tone}.fg on bg.${ground}`,
      fg: ramp.fg,
      bg,
      min: AA_TEXT,
    })),
  ]),
]

it("shows a row to pick on a dark sheet", () => {
  const { border, bg } = designTokens.color.dark
  expect(contrastRatio(border.control, bg.raised)).toBeGreaterThanOrEqual(
    AA_NON_TEXT,
  )
})

describe.each(schemes)("%s scheme tokens", (scheme) => {
  const colors = designTokens.color[scheme]
  it.each([
    ...neutralPairs(colors),
    ...accentPairs(colors),
    ...feedbackPairs(colors),
  ])("$name meets $min:1", ({ fg, bg, min }) => {
    expect(contrastRatio(fg, bg)).toBeGreaterThanOrEqual(min)
  })
})

// The colours schools and students pick for courses: the mobile palette, the
// brand, and extremes that stress the lightness search (yellow, white, black).
const eventColors = [
  "#E91E63",
  "#F44336",
  "#FF9800",
  "#FFEB3B",
  "#8BC34A",
  "#4CAF50",
  "#009688",
  "#00BCD4",
  "#2196F3",
  "#3F51B5",
  "#673AB7",
  "#9C27B0",
  "#795548",
  "#607D8B",
  "#FFFFFF",
  "#000000",
  "not-a-colour",
]

describe.each(schemes)("%s event appearance", (scheme) => {
  const colors = designTokens.color[scheme]
  const backdrops = [
    EventCanvas[scheme],
    ...(scheme === "light"
      ? [colors.bg.canvas, colors.bg.sunken]
      : [colors.bg.sunken, colors.bg.raised]),
  ]

  describe.each([false, true])("increased contrast %s", (increasedContrast) => {
    const textMin = increasedContrast ? 7 : AA_TEXT
    it.each(eventColors)("%s keeps its text and stripe readable", (color) => {
      const appearance = resolveEventAppearance({
        color,
        scheme,
        increasedContrast,
      })
      expect(
        contrastRatio(appearance.foreground, appearance.surface),
      ).toBeGreaterThanOrEqual(textMin)
      expect(
        contrastRatio(appearance.secondaryForeground, appearance.surface),
      ).toBeGreaterThanOrEqual(textMin)
      for (const backdrop of backdrops)
        expect(
          contrastRatio(appearance.accent, backdrop),
        ).toBeGreaterThanOrEqual(AA_NON_TEXT)
    })
  })

  it("falls back to slate for a colour it cannot parse", () => {
    expect(
      resolveEventAppearance({
        color: undefined,
        scheme,
        increasedContrast: false,
      }).source,
    ).toBe("#64748B")
  })
})

it.each(eventColors.filter(parseHex))(
  "the check mark shows on the disc %s",
  (color) => {
    expect(contrastRatio(markOn(color), color)).toBeGreaterThanOrEqual(
      AA_NON_TEXT,
    )
  },
)
