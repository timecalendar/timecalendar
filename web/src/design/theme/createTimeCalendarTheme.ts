import { createTheme } from "@mui/material/styles"
import { designTokens } from "../tokens"
import type { DesignTokens } from "../tokens/types"
import { components } from "./components"
import {
  CSS_VAR_PREFIX,
  toPalette,
  toShadows,
  toTransitions,
  toTypography,
} from "./foundations"

/**
 * The TimeCalendar MUI theme: light and dark schemes as CSS variables
 * (`--tc-*`) switched by the `data-light` / `data-dark` attribute, so the server
 * renders one stylesheet and `InitColorSchemeScript` picks the scheme before
 * the first paint.
 */
export const createTimeCalendarTheme = (
  tokens: DesignTokens = designTokens,
) => {
  const { color, ...design } = tokens
  return createTheme({
    cssVariables: {
      colorSchemeSelector: "data",
      cssVarPrefix: CSS_VAR_PREFIX,
    },
    colorSchemes: {
      light: { palette: toPalette(color.light) },
      dark: { palette: toPalette(color.dark) },
    },
    spacing: tokens.space.unit,
    shape: { borderRadius: tokens.radius.md },
    typography: toTypography(tokens),
    shadows: toShadows(),
    transitions: toTransitions(tokens),
    motion: { reducedMotion: "system" },
    focusVisible: {
      outlineColor: `var(--${CSS_VAR_PREFIX}-palette-border-focus)`,
      outlineWidth: tokens.focusRing.width,
      outlineOffset: tokens.focusRing.offset,
    },
    components,
    design,
  })
}

export const theme = createTimeCalendarTheme()
