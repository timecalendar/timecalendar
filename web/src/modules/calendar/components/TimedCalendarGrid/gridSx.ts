import type { Theme } from "@mui/material/styles"
import { eventTileRules } from "../eventTileSx"

// FullCalendar's classic theme reads `--fc-classic-*`: every one is bound to a
// `--tc-*` theme variable, so the grid follows the light / dark scheme with the
// rest of the page and no palette stylesheet is loaded.
export const gridSx = (theme: Theme) => {
  const { palette } = theme.vars ?? theme
  return {
    height: "100%",
    minHeight: 0,
    backgroundColor: palette.calendar.canvas,
    "--fc-classic-button": palette.fg.default,
    "--fc-classic-button-border": palette.border.default,
    "--fc-classic-button-strong": palette.fg.default,
    "--fc-classic-button-strong-border": palette.border.strong,
    "--fc-classic-button-outline": palette.border.focus,
    "--fc-classic-button-foreground": palette.fg.inverse,
    "--fc-classic-primary": palette.accent.default,
    "--fc-classic-primary-foreground": palette.fg.onAccent,
    "--fc-classic-event": palette.accent.default,
    "--fc-classic-event-contrast": palette.fg.onAccent,
    "--fc-classic-background-event": palette.accent.subtle,
    "--fc-classic-highlight": palette.accent.subtle,
    "--fc-classic-today": "transparent",
    "--fc-classic-now": palette.calendar.nowLine,
    "--fc-classic-background": palette.calendar.canvas,
    "--fc-classic-faint": palette.calendar.chrome,
    "--fc-classic-muted": palette.bg.sunken,
    "--fc-classic-strong": palette.border.default,
    "--fc-classic-foreground": palette.fg.default,
    "--fc-classic-faint-foreground": palette.fg.subtle,
    "--fc-classic-muted-foreground": palette.fg.muted,
    "--fc-classic-border": palette.calendar.gridline,
    "--fc-classic-strong-border": palette.border.default,
    "--fc-classic-small-dot-width": "8px",
    "--fc-classic-large-dot-width": "10px",
    "--fc-classic-background-event-opacity": "15%",
    "--fc-classic-background-event-foreground-opacity": "50%",
    "--fc-classic-ring-color": palette.border.focus,
    "& .fc": {
      height: "100%",
      fontFamily: theme.typography.fontFamily,
      fontSize: "0.8125rem",
      color: palette.fg.default,
    },
    "& .tc-day-header": {
      display: "flex",
      alignItems: "baseline",
      justifyContent: "center",
      gap: "6px",
      paddingBlock: "6px",
      fontWeight: 600,
      color: palette.fg.muted,
      textTransform: "capitalize",
    },
    "& .tc-day-number": {
      display: "inline-flex",
      alignItems: "center",
      justifyContent: "center",
      minWidth: 26,
      height: 26,
      paddingInline: "4px",
      borderRadius: 999,
      fontSize: "0.9375rem",
      fontWeight: 750,
      color: palette.fg.default,
    },
    "& .tc-day-header[data-today='true']": { color: palette.accent.fg },
    "& .tc-day-header[data-today='true'] .tc-day-number": {
      backgroundColor: palette.accent.default,
      color: palette.fg.onAccent,
    },
    // The line of the current time is whole, over the colour of a tile and under its
    // text: the darker of the two is drawn, and the lighter one in the dark theme.
    // The engine marks its own layers `!important`.
    "& :has(> .tc-now-line)": {
      zIndex: "2 !important",
      pointerEvents: "none",
      mixBlendMode: "darken",
      ...theme.applyStyles("dark", { mixBlendMode: "lighten" }),
    },
    "& .tc-now-line": {
      borderTopWidth: "1.5px !important",
      "&::before": {
        content: '""',
        position: "absolute",
        left: "-4px",
        top: "-5.75px",
        width: 10,
        height: 10,
        borderRadius: "50%",
        backgroundColor: palette.calendar.nowLine,
      },
    },
    // Our tile draws the event: the engine's own block stays transparent.
    "& .tc-fc-event": {
      backgroundColor: "transparent !important",
      borderColor: "transparent !important",
      boxShadow: "none !important",
      padding: "0 !important",
    },
    "& .tc-fc-event:focus-visible": {
      outline: `2px solid ${palette.border.focus}`,
      outlineOffset: 1,
      borderRadius: "6px",
    },
    "& .tc-event-tile": eventTileRules(theme),
  }
}
