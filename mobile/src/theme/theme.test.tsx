import { render, renderHook } from "@testing-library/react-native"
import { Text } from "react-native"

import { GlassSurface } from "@/components/chrome"
import { usePlatform } from "@/test-support/platform"
import {
  buildNavTheme,
  Colors,
  useDestructiveTextColor,
  useTheme,
} from "@/theme"
import {
  composite,
  contrastFloorRatio,
  contrastRatio,
  documentedContrastPairs,
  pairRatio,
} from "@/theme/contrast"

// Drive the device color scheme the token layer resolves through.
const mockUseColorScheme = jest.fn()
jest.mock("@/hooks/use-color-scheme", () => ({
  useColorScheme: () => mockUseColorScheme(),
}))

// Proof (mirrors the i18n/a11y/firebase proof tests, gated by test-mobile):
// (a) a token resolves to its light value under light and its dark value under
// dark — light/dark resolution end to end, not merely that the constants exist;
// (b) GlassSurface renders its children in Jest, where no native glass exists,
// so this exercises the fallback path (degrades to a real View, not a throw).
describe("theme", () => {
  it("resolves a token to its light value under a light scheme", async () => {
    mockUseColorScheme.mockReturnValue("light")

    const { result } = await renderHook(() => useTheme())

    expect(result.current.background).toBe(Colors.light.background)
    expect(result.current.text).toBe(Colors.light.text)
  })

  it("resolves a token to its dark value under a dark scheme", async () => {
    mockUseColorScheme.mockReturnValue("dark")

    const { result } = await renderHook(() => useTheme())

    expect(result.current.background).toBe(Colors.dark.background)
    expect(result.current.text).toBe(Colors.dark.text)
  })

  it("resolves the light tokens when the scheme is unspecified", async () => {
    // The C1 seam returns ColorSchemeName, which includes "unspecified"
    // (no device preference); useTheme maps it to light (use-theme.ts line 11).
    mockUseColorScheme.mockReturnValue("unspecified")

    const { result } = await renderHook(() => useTheme())

    expect(result.current.background).toBe(Colors.light.background)
    expect(result.current.text).toBe(Colors.light.text)
  })

  it("resolves the brand primary token per scheme", async () => {
    mockUseColorScheme.mockReturnValue("light")
    const light = await renderHook(() => useTheme())
    expect(light.result.current.primary).toBe(Colors.light.primary)

    mockUseColorScheme.mockReturnValue("dark")
    const dark = await renderHook(() => useTheme())
    expect(dark.result.current.primary).toBe(Colors.dark.primary)
  })
})

describe("contrastRatio", () => {
  it("matches known WCAG ratios", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 2)
    expect(
      contrastRatio(Colors.light.onPrimary, Colors.light.primaryStrong),
    ).toBeCloseTo(5.87, 2)
    expect(
      contrastRatio(Colors.light.primary, Colors.light.background),
    ).toBeCloseTo(4.35, 2)
  })

  it("refuses a translucent token", () => {
    expect(() =>
      contrastRatio(Colors.light.scrim, Colors.light.background),
    ).toThrow("opaque 6-digit hex")
  })
})

describe("composite", () => {
  it("returns an opaque fill unchanged", () => {
    expect(composite("#AD1457", "#ffffff")).toBe("#ad1457")
  })

  it("returns the surface under a fully transparent fill", () => {
    expect(composite("#E91E6300", "#F0F0F3")).toBe("#f0f0f3")
  })

  it("returns the fill under a fully opaque alpha", () => {
    expect(composite("#E91E63FF", "#000000")).toBe("#e91e63")
  })

  it("blends the brand wash over white", () => {
    expect(composite("#E91E631F", "#ffffff")).toBe("#fce4ec")
  })

  it("refuses a malformed fill or a translucent surface", () => {
    expect(() => composite("pink", "#ffffff")).toThrow("6- or 8-digit hex")
    expect(() => composite("#E91E63", "#00000066")).toThrow("opaque")
  })

  it("refuses a translucent background with no surface", () => {
    expect(() =>
      pairRatio({
        scheme: "light",
        foreground: "onPrimarySoft",
        background: "primarySoft",
        floor: "body",
      }),
    ).toThrow("opaque 6-digit hex")
  })
})

describe.each(
  documentedContrastPairs.map((pair) => ({
    ...pair,
    surface: pair.over === undefined ? "" : ` over ${pair.over}`,
  })),
)("$scheme $foreground on $background$surface", (pair) => {
  it(`clears the ${pair.floor} contrast floor`, () => {
    expect(pairRatio(pair)).toBeGreaterThanOrEqual(
      contrastFloorRatio[pair.floor],
    )
  })
})

describe.each([
  ["ios", "light", "#D70015"],
  ["ios", "dark", "#FF6961"],
  ["android", "light", "#B3261E"],
  ["android", "dark", "#FFB4AB"],
] as const)("useDestructiveTextColor on %s, %s", (os, scheme, expected) => {
  usePlatform(os)

  it("is the red of iPhone, or the one Android already had", async () => {
    mockUseColorScheme.mockReturnValue(scheme)
    const { result } = await renderHook(() => useDestructiveTextColor())
    expect(result.current).toBe(expected)
  })
})

// The grounds that UIKit gives a grouped list under Increase Contrast. The app
// draws neither: they are those of the native lists.
it.each([
  ["light", "#EBEBF0"],
  ["light", "#FFFFFF"],
  ["dark", "#000000"],
  ["dark", "#242426"],
] as const)(
  "the red of an action holds under Increase Contrast, %s %s",
  (scheme, ground) => {
    expect(
      contrastRatio(Colors[scheme].destructiveAction, ground),
    ).toBeGreaterThanOrEqual(contrastFloorRatio.body)
  },
)

it("leaves the red of errors and of states as it was", () => {
  expect(Colors.light).toMatchObject({
    destructive: "#B3261E",
    error: "#B3261E",
  })
  expect(Colors.dark).toMatchObject({
    destructive: "#FFB4AB",
    error: "#FFB4AB",
  })
})

describe("MinTouchTarget", () => {
  it.each([
    ["ios", 44],
    ["android", 48],
  ] as const)("resolves MinTouchTarget on %s to %d", (os, expected) => {
    jest.isolateModules(() => {
      jest.doMock("react-native/Libraries/Utilities/Platform", () =>
        jest.requireActual(`react-native/Libraries/Utilities/Platform.${os}`),
      )
      try {
        const tokens =
          jest.requireActual<typeof import("@/theme/tokens")>("@/theme/tokens")
        expect(tokens.MinTouchTarget).toBe(expected)
      } finally {
        jest.dontMock("react-native/Libraries/Utilities/Platform")
      }
    })
  })
})

// The nav↔token contract (design D4): the React Navigation theme the layout
// feeds ThemeProvider draws its surfaces and active tint from @/theme tokens, so
// nav chrome can't drift from the palette. Asserts the mapping, not a tautology
// over constants — buildNavTheme reads tokens and the test reads tokens, but the
// assertion proves the builder wires background/primary to the scheme-correct token.
describe("buildNavTheme", () => {
  it("maps background and primary to the light tokens under light", () => {
    const theme = buildNavTheme("light")

    expect(theme.colors.background).toBe(Colors.light.background)
    expect(theme.colors.primary).toBe(Colors.light.primary)
  })

  it("maps background and primary to the dark tokens under dark", () => {
    const theme = buildNavTheme("dark")

    expect(theme.colors.background).toBe(Colors.dark.background)
    expect(theme.colors.primary).toBe(Colors.dark.primary)
  })
})

describe("GlassSurface", () => {
  it("renders its children on the fallback path (no native glass in Jest)", async () => {
    const { getByText } = await render(
      <GlassSurface>
        <Text>under glass</Text>
      </GlassSurface>,
    )

    expect(getByText("under glass")).toBeTruthy()
  })
})
