import { Colors, readableClassAccent } from "@/theme"
import { contrastRatio, pairRatio } from "@/theme/contrast"

import { readableClassTint } from "./class-tint"

// The ring and exam glyph keep the class color only when it reaches 3:1 on the
// card; otherwise they take the theme outline.

describe("readableClassTint", () => {
  const light = Colors.light
  const dark = Colors.dark

  it("keeps a class color that reads on the card", () => {
    expect(
      readableClassTint("#1E5EFF", light.surfaceGrouped, light.outline),
    ).toBe("#1E5EFF")
    expect(
      readableClassTint("#FF9F0A", dark.surfaceGrouped, dark.outline),
    ).toBe("#FF9F0A")
  })

  it("falls back to the outline for a pastel on white or a near-black on dark", () => {
    expect(
      readableClassTint("#FFF3B0", light.surfaceGrouped, light.outline),
    ).toBe(light.outline)
    expect(
      readableClassTint("#202124", dark.surfaceGrouped, dark.outline),
    ).toBe(dark.outline)
  })

  it("falls back when a color is not an opaque #RRGGBB", () => {
    expect(readableClassTint("red", light.surfaceGrouped, light.outline)).toBe(
      light.outline,
    )
    expect(
      readableClassTint("#1E5EFF80", light.surfaceGrouped, light.outline),
    ).toBe(light.outline)
  })
})

describe("readableClassAccent", () => {
  const light = Colors.light
  const dark = Colors.dark

  it("preserves hue with >= 3:1 contrast for pastel colors instead of grey fallback", () => {
    const pastelPink = readableClassAccent(
      "#F8BBD0",
      "light",
      light.surfaceGrouped,
      light.outline,
    )
    expect(pastelPink).not.toBe(light.outline)
    expect(
      contrastRatio(pastelPink, light.surfaceGrouped),
    ).toBeGreaterThanOrEqual(3)

    const darkNavy = readableClassAccent(
      "#1E293B",
      "dark",
      dark.surfaceGrouped,
      dark.outline,
    )
    expect(darkNavy).not.toBe(dark.outline)
    expect(contrastRatio(darkNavy, dark.surfaceGrouped)).toBeGreaterThanOrEqual(
      3,
    )
  })

  it("falls back for invalid strings", () => {
    expect(
      readableClassAccent("red", "light", light.surfaceGrouped, light.outline),
    ).toBe(light.outline)
  })
})

describe("readableClassTint contrast", () => {
  it.each(["light", "dark"] as const)(
    "falls back to an outline that itself reaches 3:1 on the %s card",
    (scheme) => {
      expect(
        pairRatio({
          scheme,
          foreground: "outline",
          background: "surfaceGrouped",
          floor: "ui",
        }),
      ).toBeGreaterThanOrEqual(3)
    },
  )
})

// The exam countdown badge is the brand wash: the onPrimarySoft label over
// primarySoft, itself over the grouped card. Body text, so AA is 4.5:1.
describe("exam countdown badge contrast", () => {
  it.each(["light", "dark"] as const)("meets AA on the %s card", (scheme) => {
    expect(
      pairRatio({
        scheme,
        foreground: "onPrimarySoft",
        background: "primarySoft",
        over: "surfaceGrouped",
        floor: "body",
      }),
    ).toBeGreaterThanOrEqual(4.5)
  })
})
