import type { CssVarsTheme } from "@mui/material/styles"
import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { describe, expect, it } from "vitest"
import { renderThemeVarsCss, theme } from "."

const THEME_VARS_CSS_PATH = resolve(import.meta.dirname, "../theme-vars.css")

describe("theme-vars.css", () => {
  it("matches theme.generateStyleSheets() without drift", () => {
    const cssVarsTheme = theme as unknown as CssVarsTheme
    const expected = renderThemeVarsCss(cssVarsTheme.generateStyleSheets())
    const actual = readFileSync(THEME_VARS_CSS_PATH, "utf8")
    expect(
      actual,
      "src/theme-vars.css is out of date; run `pnpm --filter @timecalendar/design run generate:theme-vars`",
    ).toBe(expected)
  })

  it("declares light and dark color schemes and semantic tokens", () => {
    const css = readFileSync(THEME_VARS_CSS_PATH, "utf8")
    expect(css).toContain(":root {")
    expect(css).toContain(":root, [data-light] {")
    expect(css).toContain("[data-dark] {")
    expect(css).toContain("color-scheme: light;")
    expect(css).toContain("color-scheme: dark;")
    expect(css).toContain("--tc-palette-bg-canvas:")
    expect(css).toContain("--tc-palette-fg-default:")
    expect(css).toContain("--tc-palette-accent-default:")
  })
})
