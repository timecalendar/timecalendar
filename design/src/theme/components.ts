import ExpandMoreRounded from "@mui/icons-material/ExpandMoreRounded"
import { buttonClasses, type ButtonProps } from "@mui/material/Button"
import type { Components, CssVarsTheme, Theme } from "@mui/material/styles"
import {
  focusRing,
  iconBackground,
  menuSurface,
  overlaySurface,
} from "./foundations"

/** A button that nothing can press now, and one that is at work. */
const OFF = `&.${buttonClasses.disabled}:not(.${buttonClasses.loading})`
const BUSY = `&.${buttonClasses.loading}`

/** The room of the wheel and of the space before the label. */
const WHEEL = {
  small: { width: 12, space: 4 },
  medium: { width: 14, space: 6 },
  large: { width: 14, space: 6 },
}
const BUTTON_GAP = 8
const BUTTON_ICON = { small: 18, medium: 20, large: 22 }

/**
 * The field that the student is in. WebKit does not tell MUI about a date or
 * time field, so the input says it too: not a button that lies next to it.
 */
const IN_FIELD = "&:is(.Mui-focused, :has(> input:focus-within))"

/** A row or a chip that nothing can press: only its icon fades, never a text. */
const disabledRow = (theme: Theme) => {
  const color = (theme.vars ?? theme).palette.fg.subtle
  return {
    color,
    "& .MuiTypography-root": { color },
    "& .MuiListItemIcon-root, & .MuiChip-icon, & .MuiAccordionSummary-expandIconWrapper":
      { opacity: 0.5 },
  }
}

/** Between the edge of a menu and its rows, on the four sides. */
const MENU_INSET = 6

// Design defaults: no ripple, sentence case,
// flat outlined surfaces with elevation only on overlays, one crisp focus ring.
export const components: Components<Theme> = {
  MuiCssBaseline: {
    defaultProps: { enableColorScheme: true },
    styleOverrides: (theme: Theme) => ({
      html: { scrollPaddingTop: 96 },
      body: {
        WebkitFontSmoothing: "antialiased",
        MozOsxFontSmoothing: "grayscale",
        textRendering: "optimizeLegibility",
      },
      "img, svg, video": { maxWidth: "100%" },
      ":where(a, button, input, select, textarea, summary, [tabindex]):focus-visible":
        focusRing(theme),
      "@media (prefers-reduced-motion: reduce)": {
        "*, *::before, *::after": {
          transitionDuration: "0.01ms !important",
          animationDuration: "0.01ms !important",
          animationIterationCount: "1 !important",
          scrollBehavior: "auto !important",
        },
      },
    }),
  },
  MuiButtonBase: {
    defaultProps: { disableRipple: true, disableTouchRipple: true },
    // A button has the font of the browser unless it is given one.
    styleOverrides: { root: { fontFamily: "inherit" } },
  },
  MuiButton: {
    defaultProps: { disableElevation: true },
    styleOverrides: {
      root: ({ theme }) => {
        const { palette } = theme.vars ?? theme
        const quiet = {
          backgroundColor: palette.bg.sunken,
          color: palette.fg.default,
        }
        const { danger } = palette.feedback
        const losing = { backgroundColor: danger.bg, color: danger.fg }
        /** The same at rest and at work: MUI greys a button that loads. */
        const always = (look: Record<string, string>) => ({
          ...look,
          [BUSY]: look,
        })
        return {
          minHeight: theme.design.control.height.md,
          // For a label on two lines: one line has the height of the control.
          paddingBlock: 4,
          "--button-inset": "16px",
          paddingInline: "var(--button-inset)",
          gap: BUTTON_GAP,
          borderRadius: theme.design.radius.md,
          fontWeight: 650,
          boxShadow: "none",
          transition: `background-color ${theme.design.motion.duration.fast}ms ${theme.design.motion.easing.standard}, border-color ${theme.design.motion.duration.fast}ms ${theme.design.motion.easing.standard}`,
          "&:hover, &:active, &.Mui-focusVisible": { boxShadow: "none" },
          // Colours of its own and no opacity, so its label can be read.
          [OFF]: {
            color: palette.fg.disabled,
            [`& .${buttonClasses.icon}`]: { opacity: 0.5 },
          },
          [`& .${buttonClasses.startIcon}, & .${buttonClasses.endIcon}`]: {
            margin: 0,
          },
          // The wheel takes the place of the icon.
          [`${BUSY} .${buttonClasses.startIcon}`]: { display: "none" },
          "& .app-button-arrow": {
            transition: "transform 160ms cubic-bezier(0.2, 0, 0, 1)",
          },
          "&:hover .app-button-arrow": { transform: "translateX(3px)" },
          variants: [
            {
              props: { variant: "contained" },
              style: {
                ...always({
                  backgroundColor: palette.accent.default,
                  color: palette.fg.onAccent,
                }),
                "&:hover": { backgroundColor: palette.accent.hover },
                "&:active": { backgroundColor: palette.accent.active },
                [OFF]: { backgroundColor: palette.accent.subtle },
              },
            },
            {
              // What deletes is not what saves: the red of danger.
              props: { variant: "contained", color: "error" },
              style: {
                ...always({
                  backgroundColor: danger.solid,
                  color: palette.fg.onAccent,
                }),
                "&:hover, &:active": {
                  backgroundColor: `color-mix(in srgb, ${danger.solid} 86%, black)`,
                },
                [OFF]: { backgroundColor: danger.bg },
              },
            },
            {
              props: { variant: "contained", color: "secondary" },
              style: {
                ...always({
                  backgroundColor: palette.fg.default,
                  color: palette.fg.inverse,
                }),
                "&:hover, &:active": { backgroundColor: palette.fg.default },
                [OFF]: { backgroundColor: palette.bg.sunken },
              },
            },
            {
              props: { variant: "outlined" },
              style: {
                ...always({
                  backgroundColor: palette.bg.surface,
                  color: palette.fg.default,
                  border: `1px solid ${palette.border.strong}`,
                }),
                "&:hover": { ...quiet, borderColor: palette.border.strong },
                [OFF]: { borderColor: palette.border.default },
              },
            },
            {
              // Next to the answer that loses nothing.
              props: { variant: "outlined", color: "error" },
              style: {
                ...always({ color: danger.fg }),
                "&:hover": { ...losing, borderColor: danger.border },
              },
            },
            {
              props: { variant: "text" },
              style: {
                ...always({ color: palette.fg.muted }),
                "--button-inset": "12px",
                "&:hover": quiet,
              },
            },
            {
              props: { variant: "text", color: "error" },
              style: { ...always({ color: danger.fg }), "&:hover": losing },
            },
            {
              props: { variant: "soft" },
              style: {
                ...always({
                  backgroundColor: palette.accent.subtle,
                  color: palette.accent.fg,
                }),
                "&:hover": { backgroundColor: palette.accent.subtle },
              },
            },
            // The wheel comes before the label and keeps the width of the
            // button: its room is taken from the two sides.
            ...(["small", "medium", "large"] as const).map((size) => ({
              props: ({ loading, startIcon, ...props }: ButtonProps) =>
                Boolean(loading) && !startIcon && props.size === size,
              style: {
                paddingInline: `calc(var(--button-inset) - ${(WHEEL[size].width + WHEEL[size].space) / 2}px)`,
              },
            })),
          ],
        }
      },
      sizeSmall: ({ theme }) => ({
        minHeight: theme.design.control.height.sm,
        "--button-inset": "12px",
        borderRadius: theme.design.radius.sm + 2,
        fontSize: theme.typography.body2.fontSize,
      }),
      sizeLarge: ({ theme }) => ({
        minHeight: theme.design.control.height.lg,
        "--button-inset": "22px",
        borderRadius: theme.design.radius.lg,
        fontSize: theme.typography.body1.fontSize,
      }),
      loadingIndicator: ({ ownerState }) => {
        const size = ownerState.size ?? "medium"
        const { width, space } = WHEEL[size]
        return {
          position: "static",
          flexShrink: 0,
          justifyContent: "center",
          color: "inherit",
          transform: "none",
          // MUI makes a wheel of 16 px.
          "& > *": {
            flexShrink: 0,
            scale: ownerState.startIcon ? "1" : `${width / 16}`,
          },
          ...(ownerState.startIcon
            ? { width: BUTTON_ICON[size] }
            : { width, marginInlineEnd: space - BUTTON_GAP }),
        }
      },
    },
  },
  MuiIconButton: {
    styleOverrides: {
      root: ({ theme }) => ({
        borderRadius: theme.design.radius.md,
        color: (theme.vars ?? theme).palette.fg.muted,
        "&:hover": {
          backgroundColor: (theme.vars ?? theme).palette.bg.sunken,
          color: (theme.vars ?? theme).palette.fg.default,
        },
        "&.Mui-disabled": {
          color: (theme.vars ?? theme).palette.fg.muted,
          opacity: 0.35,
        },
        variants: [
          {
            // What deletes in each row of a list: red only when it is meant.
            props: { color: "error" },
            style: {
              "&:hover, &.Mui-focusVisible": {
                backgroundColor: (theme.vars ?? theme).palette.feedback.danger
                  .bg,
                color: (theme.vars ?? theme).palette.feedback.danger.fg,
              },
            },
          },
        ],
      }),
    },
  },
  MuiPaper: {
    defaultProps: { elevation: 0 },
    styleOverrides: {
      root: { backgroundImage: "none" },
      outlined: ({ theme }) => ({
        borderColor: (theme.vars ?? theme).palette.border.default,
      }),
    },
  },
  MuiCard: {
    defaultProps: { variant: "outlined" },
    styleOverrides: {
      root: ({ theme }) => ({ borderRadius: theme.design.radius.lg }),
    },
  },
  MuiCardContent: {
    styleOverrides: {
      root: { padding: 24, "&:last-child": { paddingBottom: 24 } },
    },
  },
  MuiAppBar: {
    defaultProps: { elevation: 0, color: "inherit" },
    styleOverrides: {
      root: ({ theme }) => ({
        backgroundColor: (theme.vars ?? theme).palette.bg.surface,
        borderBottom: `1px solid ${(theme.vars ?? theme).palette.border.subtle}`,
      }),
    },
  },
  MuiLink: {
    defaultProps: { underline: "always" },
    styleOverrides: {
      root: ({ theme }) => ({
        color: (theme.vars ?? theme).palette.accent.fg,
        fontWeight: 600,
        textUnderlineOffset: "0.2em",
        textDecorationThickness: "1px",
        textDecorationColor: "currentColor",
        "&:hover": { textDecorationThickness: "2px" },
      }),
    },
  },
  MuiChip: {
    styleOverrides: {
      root: ({ theme }) => ({
        borderRadius: theme.design.radius.full,
        fontWeight: 600,
        "&.Mui-disabled": {
          ...disabledRow(theme),
          backgroundColor: (theme.vars ?? theme).palette.bg.sunken,
        },
      }),
    },
  },
  MuiBackdrop: {
    styleOverrides: {
      root: ({ theme }) => ({
        variants: [
          {
            props: { invisible: false },
            style: {
              backgroundColor: (theme.vars ?? theme).palette.bg.overlay,
            },
          },
        ],
      }),
    },
  },
  MuiDialog: {
    styleOverrides: {
      paper: ({ theme }) =>
        overlaySurface(theme, {
          radius: theme.design.radius.xl,
          level: "overlay",
        }),
    },
  },
  MuiDialogTitle: {
    styleOverrides: {
      root: ({ theme }) => ({
        ...theme.typography.h3,
        display: "flex",
        alignItems: "center",
        gap: 8,
        padding: "20px 24px 8px",
      }),
    },
  },
  MuiDialogContent: {
    styleOverrides: { root: { padding: "8px 24px 16px" } },
  },
  MuiDialogActions: {
    styleOverrides: {
      root: {
        padding: "8px 24px 20px",
        gap: 8,
        // The main answer goes over the other one when they do not fit.
        flexWrap: "wrap-reverse",
        "& > .MuiButton-root": { flexShrink: 0, maxWidth: "100%" },
      },
    },
  },
  // Text needs the readable accent, not the one of the ground of a button.
  MuiTabs: {
    styleOverrides: {
      indicator: ({ theme }) => ({
        backgroundColor: (theme.vars ?? theme).palette.accent.fg,
      }),
    },
  },
  MuiTab: {
    styleOverrides: {
      root: ({ theme }) => ({
        "&.Mui-selected": { color: (theme.vars ?? theme).palette.accent.fg },
      }),
    },
  },
  MuiDrawer: {
    styleOverrides: {
      paper: ({ theme }) => ({
        backgroundColor: (theme.vars ?? theme).palette.bg.raised,
        backgroundImage: "none",
      }),
    },
  },
  MuiMenu: {
    styleOverrides: {
      paper: ({ theme }) => menuSurface(theme),
      list: { paddingBlock: MENU_INSET },
    },
  },
  MuiPopover: {
    styleOverrides: { paper: ({ theme }) => overlaySurface(theme) },
  },
  MuiMenuItem: {
    styleOverrides: {
      root: ({ theme }) => {
        const { palette } = theme.vars ?? theme
        return {
          marginInline: MENU_INSET,
          // Its text starts where that of a field does.
          paddingInline: 14 - MENU_INSET,
          borderRadius: theme.design.radius.sm,
          "&:hover, &.Mui-focusVisible": { backgroundColor: palette.bg.quiet },
          "&.Mui-selected, &.Mui-selected:hover": {
            backgroundColor: palette.accent.subtle,
          },
          "&.Mui-disabled": disabledRow(theme),
        }
      },
    },
  },
  // The icon of the hours, which open a list too.
  MuiSelect: {
    defaultProps: { IconComponent: ExpandMoreRounded },
    styleOverrides: {
      icon: ({ theme }) => ({
        right: 13,
        top: "calc(50% - 0.625rem)",
        fontSize: "1.25rem",
        color: (theme.vars ?? theme).palette.fg.muted,
      }),
    },
  },
  // The focus of a field is in ink: the brand red would read as an error.
  MuiFormLabel: {
    styleOverrides: {
      root: ({ theme }) => ({
        "&:is(.Mui-focused, :has(+ .MuiInputBase-root > input:focus-within)):not(.Mui-error)":
          {
            color: (theme.vars ?? theme).palette.fg.default,
          },
      }),
    },
  },
  MuiInputBase: {
    styleOverrides: {
      input: ({ theme }) => {
        const { light, dark } = (theme as unknown as CssVarsTheme).colorSchemes
        const icons = (color: string) => ({
          "&[type='date']::-webkit-calendar-picker-indicator": {
            background: iconBackground("date", color, "1.125rem"),
          },
          // The hours open a list, like a select.
          "&[type='time']::-webkit-calendar-picker-indicator": {
            background: iconBackground("open", color, "1.25rem"),
          },
        })
        const paint = (inLight: string, inDark = inLight) => ({
          ...icons(inLight),
          ...theme.applyStyles("dark", icons(inDark)),
        })
        return {
          // MUI fades it to 2.6:1 on white.
          "&::placeholder": {
            color: (theme.vars ?? theme).palette.fg.subtle,
            opacity: 1,
          },
          // The browser draws its own, bolder than every other icon.
          "&[type='date'], &[type='time']": {
            "&::-webkit-calendar-picker-indicator": {
              width: "1.125rem",
              height: "1.125rem",
              padding: 0,
              marginInlineStart: 4,
              cursor: "pointer",
              // The ring of the browser goes around the icon, not over it.
              outlineOffset: 2,
            },
          },
          ...paint(light!.palette.fg.muted, dark!.palette.fg.muted),
          // The high contrast mode has its own grounds, whatever our scheme is.
          "@media (forced-colors: active)": {
            ...paint("black"),
            "@media (prefers-color-scheme: dark)": paint("white"),
          },
        }
      },
    },
  },
  MuiOutlinedInput: {
    styleOverrides: {
      root: ({ theme }) => {
        const { palette } = theme.vars ?? theme
        return {
          borderRadius: theme.design.radius.md,
          backgroundColor: palette.bg.surface,
          "& .MuiOutlinedInput-notchedOutline": {
            borderColor: palette.border.strong,
          },
          "&:hover:not(.Mui-error) .MuiOutlinedInput-notchedOutline": {
            borderColor: palette.fg.subtle,
          },
          // From grey to ink is more than 3:1, so the line can stay fine.
          [`${IN_FIELD}:not(.Mui-error) .MuiOutlinedInput-notchedOutline`]: {
            borderColor: palette.fg.default,
            borderWidth: "1.5px",
            // The high contrast mode has one colour for every line.
            "@media (forced-colors: active)": { borderWidth: 2 },
          },
          // An error keeps its red: only a thicker line says it has the focus.
          [`${IN_FIELD}.Mui-error .MuiOutlinedInput-notchedOutline`]: {
            borderWidth: 2,
          },
        }
      },
    },
  },
  MuiAccordion: {
    defaultProps: { disableGutters: true, elevation: 0 },
    styleOverrides: {
      root: ({ theme }) => ({
        border: `1px solid ${(theme.vars ?? theme).palette.border.default}`,
        borderRadius: theme.design.radius.lg,
        "&::before": { display: "none" },
        "&.Mui-disabled": {
          backgroundColor: (theme.vars ?? theme).palette.bg.sunken,
        },
        "&:first-of-type, &:last-of-type": {
          borderRadius: theme.design.radius.lg,
        },
      }),
    },
  },
  MuiAccordionSummary: {
    styleOverrides: {
      root: ({ theme }) => ({
        paddingInline: 20,
        minHeight: 64,
        "&.Mui-disabled": disabledRow(theme),
      }),
      content: { marginBlock: 16 },
    },
  },
  MuiAccordionDetails: {
    styleOverrides: { root: { paddingInline: 20, paddingBottom: 20 } },
  },
  MuiAlert: {
    styleOverrides: {
      root: ({ theme }) => {
        const { feedback } = (theme.vars ?? theme).palette
        const tone = (ramp: (typeof feedback)["info"]) => ({
          backgroundColor: ramp.bg,
          color: ramp.fg,
          border: `1px solid ${ramp.border}`,
          "& .MuiAlert-icon": { color: ramp.fg },
        })
        return {
          borderRadius: theme.design.radius.lg,
          variants: [
            { props: { severity: "success" }, style: tone(feedback.success) },
            { props: { severity: "warning" }, style: tone(feedback.warning) },
            { props: { severity: "error" }, style: tone(feedback.danger) },
            { props: { severity: "info" }, style: tone(feedback.info) },
          ],
        }
      },
    },
  },
  MuiTooltip: {
    styleOverrides: {
      tooltip: ({ theme }) => ({
        backgroundColor: (theme.vars ?? theme).palette.fg.default,
        color: (theme.vars ?? theme).palette.fg.inverse,
        fontSize: theme.typography.caption.fontSize,
        fontWeight: 600,
        borderRadius: theme.design.radius.sm,
      }),
    },
  },
  MuiListItemButton: {
    styleOverrides: {
      root: ({ theme }) => ({
        borderRadius: theme.design.radius.md,
        "&.Mui-disabled": disabledRow(theme),
      }),
    },
  },
}
