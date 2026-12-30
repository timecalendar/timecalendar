import "@mui/material/styles"
import "@mui/material/Button"
import "@mui/material/Typography"
import type { CSSProperties } from "react"
import type { DesignTokens, SchemeColors } from "../tokens/types"

type ThemeDesign = Omit<DesignTokens, "color">

declare module "@mui/material/styles" {
  interface CssThemeVariables {
    enabled: true
  }

  interface Palette {
    bg: SchemeColors["bg"]
    fg: SchemeColors["fg"]
    border: SchemeColors["border"]
    accent: SchemeColors["accent"]
    feedback: SchemeColors["feedback"]
    calendar: SchemeColors["calendar"]
    elevation: SchemeColors["elevation"]
  }
  interface PaletteOptions {
    bg?: SchemeColors["bg"]
    fg?: SchemeColors["fg"]
    border?: SchemeColors["border"]
    accent?: SchemeColors["accent"]
    feedback?: SchemeColors["feedback"]
    calendar?: SchemeColors["calendar"]
    elevation?: SchemeColors["elevation"]
  }

  interface TypographyVariants {
    display: CSSProperties
    title: CSSProperties
    label: CSSProperties
    code: CSSProperties
  }
  interface TypographyVariantsOptions {
    display?: CSSProperties
    title?: CSSProperties
    label?: CSSProperties
    code?: CSSProperties
  }

  interface Theme {
    design: ThemeDesign
  }
  interface ThemeOptions {
    design?: ThemeDesign
  }
  interface CssVarsThemeOptions {
    design?: ThemeDesign
  }
}

declare module "@mui/material/Button" {
  interface ButtonPropsVariantOverrides {
    soft: true
  }
}

declare module "@mui/material/Typography" {
  interface TypographyPropsVariantOverrides {
    display: true
    title: true
    label: true
    code: true
  }
}
