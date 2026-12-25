import { useColorScheme, useTheme } from "@mui/material/styles"
import type { CSSProperties } from "react"
import type { ToasterProps } from "sonner"
import { ToasterBesideDialogs } from "./ToasterBesideDialogs"

export type { ToasterProps }

// Sonner draws its toasts from these custom properties. Plain toasts are an
// inverted `fg.default` pill; `richColors` maps typed toasts onto the feedback
// ramps, all through the theme's CSS variables.
export const Toaster = (props: ToasterProps) => {
  const theme = useTheme()
  const { colorScheme } = useColorScheme()
  const { palette } = theme.vars ?? theme
  const { success, warning, danger, info } = palette.feedback
  const style = {
    "--normal-bg": palette.fg.default,
    "--normal-text": palette.fg.inverse,
    "--normal-border": palette.fg.default,
    "--success-bg": success.bg,
    "--success-text": success.fg,
    "--success-border": success.border,
    "--warning-bg": warning.bg,
    "--warning-text": warning.fg,
    "--warning-border": warning.border,
    "--error-bg": danger.bg,
    "--error-text": danger.fg,
    "--error-border": danger.border,
    "--info-bg": info.bg,
    "--info-text": info.fg,
    "--info-border": info.border,
    "--border-radius": `${theme.design.radius.lg}px`,
    fontFamily: theme.typography.fontFamily,
  } as CSSProperties

  return (
    <ToasterBesideDialogs
      theme={colorScheme ?? "light"}
      position="bottom-center"
      richColors
      style={style}
      toastOptions={{
        style: {
          boxShadow: palette.elevation.overlay,
          fontSize: theme.typography.body2.fontSize,
          fontWeight: 600,
        },
        // A button has the font of the browser unless it is given one.
        actionButtonStyle: { fontFamily: "inherit" },
        cancelButtonStyle: { fontFamily: "inherit" },
      }}
      {...props}
    />
  )
}
