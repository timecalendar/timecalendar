import { SWATCH_PRESETS } from "@/features/personal-events/ui/color-swatch-presets"
import { contrastRatio } from "@/theme/contrast"
import { Colors } from "@/theme/tokens"

import {
  DARK_SURFACE_SEPARATION,
  type EventAppearanceScheme,
  EventCanvas,
  EventFallbackColor,
  LIGHT_SURFACE_SEPARATION,
  resolveEventAppearance,
  resolveEventInk,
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
    appearance.secondaryForeground,
    appearance.accent,
    appearance.border,
    appearance.outline,
  ]) {
    expect(value).toMatch(OPAQUE_HEX)
  }
  expect(
    contrastRatio(appearance.foreground, appearance.surface),
  ).toBeGreaterThanOrEqual(increasedContrast ? 7 : 4.5)
  // A cancelled class has no surface: its text is on the page itself.
  for (const page of [
    Colors[scheme].background,
    Colors[scheme].calendarCanvas,
    Colors[scheme].calendarChrome,
  ]) {
    expect(contrastRatio(appearance.foreground, page)).toBeGreaterThanOrEqual(
      increasedContrast ? 7 : 4.5,
    )
  }
  expect(
    contrastRatio(appearance.secondaryForeground, appearance.surface),
  ).toBeGreaterThanOrEqual(increasedContrast ? 7 : 4.5)
  expect(
    contrastRatio(appearance.accent, CANVAS[scheme]),
  ).toBeGreaterThanOrEqual(increasedContrast ? 4.5 : 3)
  if (scheme === "dark") {
    // The tile reads as a plate on the dark grid, and its stripe still
    // separates on pure-black and grouped dark surfaces (agenda, home).
    expect(
      contrastRatio(appearance.surface, CANVAS.dark),
    ).toBeGreaterThanOrEqual(DARK_SURFACE_SEPARATION)
    expect(
      contrastRatio(appearance.accent, Colors.dark.background),
    ).toBeGreaterThanOrEqual(3)
    expect(
      contrastRatio(appearance.accent, Colors.dark.surfaceGrouped),
    ).toBeGreaterThanOrEqual(3)
  } else {
    // Light tiles and unboxed tag pills stay distinct on the iOS grouped
    // canvas (#F2F2F7) as well as white calendars and agenda screens, and
    // their stripe clears 3:1 against light element/grouped surfaces.
    expect(
      contrastRatio(appearance.surface, Colors.light.backgroundGrouped),
    ).toBeGreaterThanOrEqual(LIGHT_SURFACE_SEPARATION)
    expect(
      contrastRatio(appearance.accent, Colors.light.backgroundElement),
    ).toBeGreaterThanOrEqual(3)
    expect(
      contrastRatio(appearance.accent, Colors.light.backgroundGrouped),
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

  it("separates dark tiles cleanly above the obsidian calendar canvas", () => {
    expect(EventCanvas.dark).toBe(Colors.dark.calendarCanvas.toUpperCase())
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

  it("preserves vivid hue chroma in dark mode while keeping neutral slate muted", () => {
    const channelSpread = (hex: string) => {
      const channels = [1, 3, 5].map((i) =>
        Number.parseInt(hex.slice(i, i + 2), 16),
      )
      return Math.max(...channels) - Math.min(...channels)
    }
    const vivid = resolveEventAppearance({
      color: "#E91E63",
      scheme: "dark",
      increasedContrast: false,
    })
    const slate = resolveEventAppearance({
      color: EventFallbackColor,
      scheme: "dark",
      increasedContrast: false,
    })
    const white = resolveEventAppearance({
      color: "#FFFFFF",
      scheme: "dark",
      increasedContrast: false,
    })
    // Vivid rose keeps strong chroma on its surface and stripe rather than washing out to grey.
    expect(channelSpread(vivid.surface)).toBeGreaterThanOrEqual(32)
    expect(channelSpread(vivid.accent)).toBeGreaterThanOrEqual(80)
    // Neutral white stays strictly achromatic; slate stays subtly tinted, never neon blue.
    expect(channelSpread(white.surface)).toBe(0)
    expect(channelSpread(slate.surface)).toBeLessThan(24)
    expect(channelSpread(slate.accent)).toBeLessThan(48)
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

  it("outlines in the foreground under increased contrast and uses a hue-tinted border otherwise", () => {
    const normal = resolveEventAppearance({
      color: "#E91E63",
      scheme: "dark",
      increasedContrast: false,
    })
    expect(normal.border).not.toBe(normal.foreground)
    expect(normal.border).not.toBe(normal.surface)

    const appearance = resolveEventAppearance({
      color: "#E91E63",
      scheme: "dark",
      increasedContrast: true,
    })
    expect(appearance.outline).toBe(appearance.foreground)
    expect(appearance.border).toBe(appearance.foreground)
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

describe("resolveEventInk", () => {
  it("is readable as text on the page for every color", () => {
    for (const { color, scheme, increasedContrast } of cases([
      ...PALETTE,
      ...GRID,
    ])) {
      const page = Colors[scheme].background
      const ink = resolveEventInk({ color, scheme, increasedContrast, page })
      expect(contrastRatio(ink, page)).toBeGreaterThanOrEqual(
        increasedContrast ? 7 : 4.5,
      )
    }
  })

  it("is the color of the swatch when that one is readable", () => {
    const input = {
      color: "#00796B",
      scheme: "light",
      increasedContrast: false,
    } as const
    expect(resolveEventInk({ ...input, page: Colors.light.background })).toBe(
      resolveEventAppearance(input).accent,
    )
  })

  it("caches frozen appearances and ink across repeated, mixed-case, and invalid inputs", () => {
    for (const scheme of SCHEMES) {
      for (const { increasedContrast } of POLICIES) {
        const upper = resolveEventAppearance({
          color: "#2563EB",
          scheme,
          increasedContrast,
        })
        const lower = resolveEventAppearance({
          color: "#2563eb",
          scheme,
          increasedContrast,
        })
        expect(lower).toBe(upper)
        expect(Object.isFrozen(upper)).toBe(true)

        const fallback = resolveEventAppearance({
          color: EventFallbackColor,
          scheme,
          increasedContrast,
        })
        expect(
          resolveEventAppearance({
            color: "invalid",
            scheme,
            increasedContrast,
          }),
        ).toBe(fallback)
        expect(
          resolveEventAppearance({
            color: undefined,
            scheme,
            increasedContrast,
          }),
        ).toBe(fallback)

        const page = Colors[scheme].background
        const firstInk = resolveEventInk({
          color: "#2563EB",
          scheme,
          increasedContrast,
          page,
        })
        const secondInk = resolveEventInk({
          color: "#2563eb",
          scheme,
          increasedContrast,
          page: page.toLowerCase(),
        })
        expect(secondInk).toBe(firstInk)

        const invalidPageInk = resolveEventInk({
          color: "#2563EB",
          scheme,
          increasedContrast,
          page: "bad",
        })
        const canvasPageInk = resolveEventInk({
          color: "#2563EB",
          scheme,
          increasedContrast,
          page: EventCanvas[scheme],
        })
        expect(invalidPageInk).toBe(canvasPageInk)
      }
    }
  })

  it("stays deterministic when more than 512 distinct colors evict older cache entries", () => {
    const sample = "#1E88E5"
    const expected = {
      ...resolveEventAppearance({
        color: sample,
        scheme: "light",
        increasedContrast: false,
      }),
    }
    const expectedInk = resolveEventInk({
      color: sample,
      scheme: "light",
      increasedContrast: false,
      page: Colors.light.background,
    })
    for (let i = 0; i < 600; i += 1) {
      const hex = `#${i.toString(16).padStart(6, "0")}`
      resolveEventAppearance({
        color: hex,
        scheme: "light",
        increasedContrast: false,
      })
      resolveEventInk({
        color: hex,
        scheme: "light",
        increasedContrast: false,
        page: Colors.light.background,
      })
    }
    expect(
      resolveEventAppearance({
        color: sample,
        scheme: "light",
        increasedContrast: false,
      }),
    ).toEqual(expected)
    expect(
      resolveEventInk({
        color: sample,
        scheme: "light",
        increasedContrast: false,
        page: Colors.light.background,
      }),
    ).toBe(expectedInk)
  })
})
