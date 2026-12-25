export type Scheme = "light" | "dark"

/** One semantic tone: text, tinted ground, hairline and a solid fill. */
export type ColorRamp = {
  fg: string
  bg: string
  border: string
  solid: string
}

export type ElevationLevel = "none" | "sm" | "md" | "lg" | "overlay"

export type FeedbackTone = "success" | "warning" | "danger" | "info"

export type SchemeColors = {
  bg: {
    canvas: string
    surface: string
    raised: string
    sunken: string
    /** The row under the pointer on a raised surface: never darker than it. */
    quiet: string
    /** A menu: one step above the sheet that it opens on. */
    menu: string
    overlay: string
  }
  fg: {
    default: string
    muted: string
    subtle: string
    /** The label of a button that nothing can press now: quiet, still 4.5:1. */
    disabled: string
    onAccent: string
    inverse: string
  }
  border: {
    subtle: string
    default: string
    strong: string
    /**
     * The line around a row to pick. The circle in the row says what it is; on
     * dark, where a faint line disappears, the line has 3:1 too.
     */
    control: string
    focus: string
  }
  accent: {
    /** The brand rose, decorative only (logo, now line): not AA for text. */
    brand: string
    default: string
    hover: string
    active: string
    subtle: string
    fg: string
  }
  feedback: Record<FeedbackTone, ColorRamp>
  calendar: {
    canvas: string
    chrome: string
    gridline: string
    nowLine: string
  }
  elevation: Record<ElevationLevel, string>
}

export type FontRole = "sans" | "mono"

export type TypeStyle = {
  fontSize: string
  lineHeight: number
  fontWeight: number
  letterSpacing?: string
  fontFamily?: FontRole
}

export type TypeRole =
  | "display"
  | "h1"
  | "h2"
  | "h3"
  | "title"
  | "body"
  | "bodySm"
  | "label"
  | "caption"
  | "code"

export type DesignTokens = {
  color: Record<Scheme, SchemeColors>
  font: Record<FontRole, string>
  type: Record<TypeRole, TypeStyle>
  space: { unit: number }
  radius: Record<"none" | "sm" | "md" | "lg" | "xl" | "full", number>
  motion: {
    duration: Record<"fast" | "base" | "slow", number>
    easing: Record<"standard" | "emphasized" | "exit", string>
  }
  focusRing: { width: number; offset: number }
  control: { height: Record<"sm" | "md" | "lg", number> }
}
