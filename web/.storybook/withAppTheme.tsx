import CssBaseline from "@mui/material/CssBaseline"
import { ThemeProvider } from "@mui/material/styles"
import type { Decorator } from "@storybook/react-vite"
import { theme } from "../src/design/theme"

export type Scheme = "light" | "dark"

// Stories follow the toolbar scheme without touching storage.
export const withAppTheme: Decorator = (Story, { globals }) => {
  const scheme: Scheme = globals.scheme === "dark" ? "dark" : "light"
  return (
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
  )
}
