import CssBaseline from "@mui/material/CssBaseline"
import { ThemeProvider } from "@mui/material/styles"
import type { Decorator } from "@storybook/react-vite"
import { I18nextProvider } from "react-i18next"
import { theme } from "@timecalendar/design/theme"
import { i18n } from "../src/lib/i18n"
import { registerAllLocales } from "../src/test/allLocales"

export type Scheme = "light" | "dark"

registerAllLocales(i18n)
const english = i18n.cloneInstance({ lng: "en" })

// Stories follow the toolbar scheme and language without touching storage. The
// app itself is in French.
export const withAppTheme: Decorator = (Story, { globals }) => {
  const scheme: Scheme = globals.scheme === "dark" ? "dark" : "light"
  const instance = globals.language === "en" ? english : i18n
  return (
    <I18nextProvider i18n={instance}>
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
