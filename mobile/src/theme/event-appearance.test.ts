import { SWATCH_PRESETS } from "@/features/personal-events/ui/color-swatch-presets"
import { contrastRatio } from "@/theme/contrast"
import { Colors } from "@/theme/tokens"

import {
  DARK_SURFACE_SEPARATION,
  type EventAppearanceScheme,
  EventCanvas,
  EventFallbackColor,
  resolveEventAppearance,
} from "./event-appearance"

const OPAQUE_HEX = /^#[0-9A-F]{6}$/
const CANVAS = EventCanvas
const SCHEMES = ["light", "dark"] as const
const POLICIES = [
  { increasedContrast: false, policy: "normal" },
  { increasedContrast: true, policy: "increased contrast" },
] as const

const PALETTE = [...SWATCH_PRESETS, EventFallbackColor]
const STEPS = ["00", "33", "66", "99", "CC", "FF"]
const GRID = STEPS.flatMap((red) =>
  STEPS.flatMap((green) => STEPS.map((blue) => `#${red}${green}${blue}`)),
)

function cases(colors: readonly string[]) {
  return colors.flatMap((color) =>
    SCHEMES.flatMap((scheme) =>
      POLICIES.map(({ increasedContrast, policy }) => ({
        color,
        scheme,
        increasedContrast,
        policy,
      })),
    ),
  )
}

function expectFloors(
  color: string,
  scheme: EventAppearanceScheme,
  increasedContrast: boolean,
) {
  const appearance = resolveEventAppearance({
    color,
    scheme,
    increasedContrast,
  })
  for (const value of [
    appearance.source,
    appearance.surface,
    appearance.foreground,
    appearance.accent,
    appearance.outline,
  ]) {
    expect(value).toMatch(OPAQUE_HEX)
  }
  expect(
    contrastRatio(appearance.foreground, appearance.surface),
  ).toBeGreaterThanOrEqual(increasedContrast ? 7 : 4.5)
  expect(
    contrastRatio(appearance.accent, CANVAS[scheme]),
  ).toBeGreaterThanOrEqual(3)
  if (scheme === "dark") {
    // The tile reads as a plate on the dark grid, and its stripe still
    // separates on the pure-black list background (agenda, home).
    expect(
      contrastRatio(appearance.surface, CANVAS.dark),
    ).toBeGreaterThanOrEqual(DARK_SURFACE_SEPARATION)
    expect(
      contrastRatio(appearance.accent, Colors.dark.background),
    ).toBeGreaterThanOrEqual(3)
  } else {
    // Light tiles sit on the calendar's light grid surface, not pure white.
    expect(
      contrastRatio(appearance.accent, Colors.light.backgroundElement),
    ).toBeGreaterThanOrEqual(3)
  }
}

describe("event appearance", () => {
  it("normalizes lowercase hex input to uppercase", () => {
    const appearance = resolveEventAppearance({
      color: "#1e88e5",
      scheme: "light",
      increasedContrast: false,
    })
    expect(appearance.source).toBe("#1E88E5")
    expect(appearance.increasedContrast).toBe(false)
    expectFloors("#1e88e5", "light", false)
  })

  it("composites dark tiles over the dark grid surface, not pure black", () => {
    expect(EventCanvas.dark).toBe(Colors.dark.backgroundElement.toUpperCase())
    for (const color of [EventFallbackColor, "#1E3A8A", "#000000"]) {
      const appearance = resolveEventAppearance({
        color,
        scheme: "dark",
        increasedContrast: false,
      })
      // Lighter than the grid, never sunk below it.
      expect(contrastRatio(appearance.surface, "#000000")).toBeGreaterThan(
        contrastRatio(EventCanvas.dark, "#000000"),
      )
    }
  })

  it.each([
    "#000000",
    "#FFFFFF",
    "#FF0000",
    "#00FF00",
    "#0000FF",
    "#64748B",
    "bad",
  ])("keeps %s opaque and contrast-safe across policies", (color) => {
    for (const scheme of SCHEMES) {
      for (const { increasedContrast } of POLICIES) {
        expectFloors(color, scheme, increasedContrast)
      }
    }
  })

  it.each([undefined, "#fff", "#1E88E5CC", 42])(
    "resolves %p to the fallback appearance",
    (color) => {
      expect(
        resolveEventAppearance({
          color,
          scheme: "light",
          increasedContrast: false,
        }),
      ).toEqual(
        resolveEventAppearance({
          color: EventFallbackColor,
          scheme: "light",
          increasedContrast: false,
        }),
      )
    },
  )

  it("outlines in the foreground under increased contrast", () => {
    const appearance = resolveEventAppearance({
      color: "#E91E63",
      scheme: "dark",
      increasedContrast: true,
    })
    expect(appearance.outline).toBe(appearance.foreground)
    expect(appearance.increasedContrast).toBe(true)
  })

  it.each(["#03A9F4", "#4CAF50", "#FF9800"])(
    "keeps the light %s stripe at 3:1 on the light grid surface",
    (color) => {
      for (const { increasedContrast } of POLICIES) {
        const { accent } = resolveEventAppearance({
          color,
          scheme: "light",
          increasedContrast,
        })
        expect(
          contrastRatio(accent, Colors.light.backgroundElement),
        ).toBeGreaterThanOrEqual(3)
      }
    },
  )

  it("meets WCAG tile contrast floors across all palette presets", () => {
    for (const { color, scheme, increasedContrast } of cases(PALETTE)) {
      expectFloors(color, scheme, increasedContrast)
    }
  })

  it("meets WCAG tile contrast floors across the 216-color RGB grid", () => {
    for (const { color, scheme, increasedContrast } of cases(GRID)) {
      expectFloors(color, scheme, increasedContrast)
    }
  })
})
