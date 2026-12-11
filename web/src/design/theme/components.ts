import { buttonClasses } from "@mui/material/Button"
import type { Components, Theme } from "@mui/material/styles"
import { focusRing, overlaySurface } from "./foundations"

// Company defaults (shared with @cotto/design): no ripple, sentence case,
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
        return {
          minHeight: theme.design.control.height.md,
          paddingBlock: 0,
          paddingInline: 16,
          gap: 8,
          borderRadius: theme.design.radius.md,
          fontWeight: 650,
          boxShadow: "none",
          transition: `background-color ${theme.design.motion.duration.fast}ms ${theme.design.motion.easing.standard}, border-color ${theme.design.motion.duration.fast}ms ${theme.design.motion.easing.standard}`,
          "&:hover, &:active, &.Mui-focusVisible": { boxShadow: "none" },
          [`&.${buttonClasses.disabled}`]: { opacity: 0.5 },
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
              props: { variant: "contained", color: "secondary" },
              style: {
                backgroundColor: palette.fg.default,
                color: palette.fg.inverse,
                "&:hover, &:active": { backgroundColor: palette.fg.default },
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
              props: { variant: "text" },
              style: {
                color: palette.fg.muted,
                paddingInline: 12,
                "&:hover": quiet,
              },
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
  MuiDrawer: {
    styleOverrides: {
      paper: ({ theme }) => ({
        backgroundColor: (theme.vars ?? theme).palette.bg.raised,
        backgroundImage: "none",
      }),
    },
  },
  MuiMenu: {
    styleOverrides: { paper: ({ theme }) => overlaySurface(theme) },
  },
  MuiPopover: {
    styleOverrides: { paper: ({ theme }) => overlaySurface(theme) },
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
          "&:hover .MuiOutlinedInput-notchedOutline": {
            borderColor: palette.fg.subtle,
          },
          "&.Mui-focused .MuiOutlinedInput-notchedOutline": {
            borderColor: palette.border.focus,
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
