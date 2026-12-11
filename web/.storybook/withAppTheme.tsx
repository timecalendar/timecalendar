import CssBaseline from "@mui/material/CssBaseline"
import { ThemeProvider } from "@mui/material/styles"
import type { Decorator } from "@storybook/react-vite"
import { I18nextProvider } from "react-i18next"
import { theme } from "@timecalendar/design/theme"
import { i18n } from "../src/lib/i18n"

export type Scheme = "light" | "dark"

// Stories follow the toolbar scheme without touching storage, and render the
// app's French catalogs through its i18next instance.
export const withAppTheme: Decorator = (Story, { globals }) => {
  const scheme: Scheme = globals.scheme === "dark" ? "dark" : "light"
  return (
    <I18nextProvider i18n={i18n}>
      <ThemeProvider
        key={scheme}
        theme={theme}
        defaultMode={scheme}
        storageManager={null}
        noSsr
      >
        <CssBaseline />
        <Story />
      </ThemeProvider>
    </I18nextProvider>
  )
}
