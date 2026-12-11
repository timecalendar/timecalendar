import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"

// The app's vite.config.ts builds the TanStack Start server with Nitro;
// Storybook renders the design system and the calendar kit (no server
// functions), so it starts from React alone. The stories of
// @timecalendar/design share the app's singletons (the list in vite.config.ts).
export default defineConfig({
  resolve: {
    tsconfigPaths: true,
    dedupe: [
      "react",
      "react-dom",
      "@emotion/react",
      "@emotion/styled",
      "@mui/material",
      "react-i18next",
      "sonner",
    ],
  },
  plugins: [react()],
})
