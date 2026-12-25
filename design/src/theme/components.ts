import { buttonClasses } from "@mui/material/Button"
import type { Components, Theme } from "@mui/material/styles"
import { focusRing, iconMask, menuSurface, overlaySurface } from "./foundations"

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
        return {
          minHeight: theme.design.control.height.md,
          // For a label on two lines: one line has the height of the control.
          paddingBlock: 4,
          paddingInline: 16,
          gap: 8,
          borderRadius: theme.design.radius.md,
          fontWeight: 650,
          boxShadow: "none",
          transition: `background-color ${theme.design.motion.duration.fast}ms ${theme.design.motion.easing.standard}, border-color ${theme.design.motion.duration.fast}ms ${theme.design.motion.easing.standard}`,
          "&:hover, &:active, &.Mui-focusVisible": { boxShadow: "none" },
          // It keeps its label while it loads: the spinner alone is too faint.
          [`&.${buttonClasses.disabled}`]: {
            opacity: 0.5,
            color: palette.fg.muted,
          },
          [`& .${buttonClasses.startIcon}, & .${buttonClasses.endIcon}`]: {
            margin: 0,
          },
          variants: [
            {
              props: { variant: "contained" },
              style: {
                backgroundColor: palette.accent.default,
                color: palette.fg.onAccent,
                "&:hover": { backgroundColor: palette.accent.hover },
                "&:active": { backgroundColor: palette.accent.active },
                [`&.${buttonClasses.disabled}`]: {
                  backgroundColor: palette.accent.default,
                  color: palette.fg.onAccent,
                },
              },
            },
            {
              // What deletes is not what saves: the red of danger.
              props: { variant: "contained", color: "error" },
              style: {
                backgroundColor: danger.solid,
                "&:hover, &:active": {
                  backgroundColor: `color-mix(in srgb, ${danger.solid} 86%, black)`,
                },
                [`&.${buttonClasses.disabled}`]: {
                  backgroundColor: danger.solid,
                },
              },
            },
            {
              props: { variant: "contained", color: "secondary" },
              style: {
                backgroundColor: palette.fg.default,
                color: palette.fg.inverse,
                "&:hover, &:active": { backgroundColor: palette.fg.default },
                [`&.${buttonClasses.disabled}`]: {
                  backgroundColor: palette.fg.default,
                  color: palette.fg.inverse,
                },
              },
            },
            {
              props: { variant: "outlined" },
              style: {
                backgroundColor: palette.bg.surface,
                color: palette.fg.default,
                border: `1px solid ${palette.border.strong}`,
                "&:hover": { ...quiet, borderColor: palette.border.strong },
              },
            },
            {
              // Next to the answer that loses nothing.
              props: { variant: "outlined", color: "error" },
              style: {
                color: danger.fg,
                "&:hover": { ...losing, borderColor: danger.border },
              },
            },
            {
              props: { variant: "text" },
              style: {
                color: palette.fg.muted,
                paddingInline: 12,
                "&:hover": quiet,
              },
            },
            {
              props: { variant: "text", color: "error" },
              style: { color: danger.fg, "&:hover": losing },
            },
            {
              props: { variant: "soft" },
              style: {
                backgroundColor: palette.accent.subtle,
                color: palette.accent.fg,
                "&:hover": { backgroundColor: palette.accent.subtle },
              },
            },
          ],
        }
      },
      sizeSmall: ({ theme }) => ({
        minHeight: theme.design.control.height.sm,
        paddingInline: 12,
        borderRadius: theme.design.radius.sm + 2,
        fontSize: theme.typography.body2.fontSize,
      }),
      sizeLarge: ({ theme }) => ({
        minHeight: theme.design.control.height.lg,
        paddingInline: 22,
        borderRadius: theme.design.radius.lg,
        fontSize: theme.typography.body1.fontSize,
      }),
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
    styleOverrides: { root: { padding: "8px 24px 20px", gap: 8 } },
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
        }
      },
    },
  },
  // The focus of a field is in ink: the brand red would read as an error.
  MuiFormLabel: {
    styleOverrides: {
      root: ({ theme }) => ({
        "&.Mui-focused:not(.Mui-error)": {
          color: (theme.vars ?? theme).palette.fg.default,
        },
      }),
    },
  },
  MuiInputBase: {
    styleOverrides: {
      input: ({ theme }) => {
        const { fg } = (theme.vars ?? theme).palette
        // The browser draws its own, bolder than every other icon.
        const indicator = (icon: ReturnType<typeof iconMask>) => ({
          ...icon,
          width: "1.125rem",
          height: "1.125rem",
          padding: 0,
          marginInlineStart: 4,
          cursor: "pointer",
        })
        return {
          "&[type='date']::-webkit-calendar-picker-indicator": indicator(
            iconMask("date", fg.muted, "1.125rem"),
          ),
          // The hours open a list, like a select.
          "&[type='time']::-webkit-calendar-picker-indicator": indicator(
            iconMask("open", fg.muted, "1.25rem"),
          ),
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
          "&.Mui-focused:not(.Mui-error) .MuiOutlinedInput-notchedOutline": {
            borderColor: palette.fg.default,
            borderWidth: "1.5px",
          },
          // An error keeps its red: only a thicker line says it has the focus.
          "&.Mui-focused.Mui-error .MuiOutlinedInput-notchedOutline": {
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
        "&:first-of-type, &:last-of-type": {
          borderRadius: theme.design.radius.lg,
        },
      }),
    },
  },
  MuiAccordionSummary: {
    styleOverrides: {
      root: { paddingInline: 20, minHeight: 64 },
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
      root: ({ theme }) => ({ borderRadius: theme.design.radius.md }),
    },
  },
}
