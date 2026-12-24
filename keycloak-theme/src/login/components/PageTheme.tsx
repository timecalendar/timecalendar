import CssBaseline from "@mui/material/CssBaseline"
import { ThemeProvider } from "@mui/material/styles"
import type { ReactNode } from "react"
import { theme } from "@timecalendar/design/theme"
import "@timecalendar/design/fonts.css"

/** Light or dark as the phone or the computer says. Nothing is stored. */
export const PageTheme = ({ children }: { children: ReactNode }) => (
  <ThemeProvider theme={theme} defaultMode="system" storageManager={null} noSsr>
    <CssBaseline />
    {children}
  </ThemeProvider>
)
