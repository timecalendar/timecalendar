import type {
  PaletteOptions,
  Shadows,
  Theme,
  TypographyVariantsOptions,
} from "@mui/material/styles"
import type {
  DesignTokens,
  ElevationLevel,
  SchemeColors,
  TypeStyle,
} from "../tokens/types"

export const CSS_VAR_PREFIX = "tc"

export const toPalette = (colors: SchemeColors): PaletteOptions => ({
  primary: {
    main: colors.accent.default,
    light: colors.accent.hover,
    dark: colors.accent.active,
    contrastText: colors.fg.onAccent,
  },
  secondary: { main: colors.fg.default, contrastText: colors.fg.inverse },
  error: { main: colors.feedback.danger.fg, contrastText: colors.fg.inverse },
  warning: {
    main: colors.feedback.warning.fg,
    contrastText: colors.fg.inverse,
  },
  success: {
    main: colors.feedback.success.fg,
    contrastText: colors.fg.inverse,
  },
  info: { main: colors.feedback.info.fg, contrastText: colors.fg.inverse },
  background: { default: colors.bg.canvas, paper: colors.bg.surface },
  text: {
    primary: colors.fg.default,
    secondary: colors.fg.muted,
    disabled: colors.fg.subtle,
  },
  divider: colors.border.subtle,
  ...colors,
})

export const toTypography = ({
  font,
  type,
}: DesignTokens): TypographyVariantsOptions => {
  const style = ({ fontFamily = "sans", ...rest }: TypeStyle) => ({
    ...rest,
    fontFamily: font[fontFamily],
  })
  return {
    fontFamily: font.sans,
    display: style(type.display),
    h1: style(type.h1),
    h2: style(type.h2),
    h3: style(type.h3),
    h4: style(type.title),
    h5: style(type.title),
    h6: style(type.title),
    title: style(type.title),
    subtitle1: style(type.title),
    subtitle2: style(type.label),
    body1: style(type.body),
    body2: style(type.bodySm),
    label: style(type.label),
    caption: style(type.caption),
    overline: { ...style(type.caption), fontWeight: 700, letterSpacing: 0 },
    code: style(type.code),
    // Sentence case everywhere: no uppercase buttons.
    button: { ...style(type.label), textTransform: "none" },
  }
}

// MUI's 0–24 elevation scale collapses onto the token levels, read from the
// scheme's CSS variables so dark mode gets its own shadows. Surfaces rest at 0;
// menus ask for 8 (md) and dialogs for 24 (overlay).
const levelAt = (index: number): ElevationLevel => {
  if (index === 1) return "sm"
  if (index <= 12) return "md"
  if (index <= 20) return "lg"
  return "overlay"
}

export const toShadows = () =>
  Array.from({ length: 25 }, (_, index) =>
    index === 0
      ? "none"
      : `var(--${CSS_VAR_PREFIX}-palette-elevation-${levelAt(index)})`,
  ) as Shadows

export const toTransitions = ({
  motion: { duration, easing },
}: DesignTokens) => ({
  duration: {
    shortest: duration.fast,
    shorter: duration.fast,
    short: duration.base,
    standard: duration.base,
    complex: duration.slow,
    enteringScreen: duration.base,
    leavingScreen: duration.fast,
  },
  easing: {
    easeInOut: easing.standard,
    easeOut: easing.standard,
    easeIn: easing.exit,
    sharp: easing.standard,
  },
})

/** The keyboard focus ring for elements MUI does not ring itself. */
export const focusRing = (theme: Theme) => ({
  outline: `${theme.design.focusRing.width}px solid ${(theme.vars ?? theme).palette.border.focus}`,
  outlineOffset: theme.design.focusRing.offset,
})

/** A floating surface: raised ground, overlay radius and shadow. */
export const overlaySurface = (
  theme: Theme,
  {
    radius = theme.design.radius.lg,
    level = "md",
  }: { radius?: number; level?: ElevationLevel } = {},
) => {
  const { palette } = theme.vars ?? theme
  return {
    backgroundColor: palette.bg.raised,
    backgroundImage: "none",
    borderRadius: radius,
    boxShadow: palette.elevation[level],
  }
}
