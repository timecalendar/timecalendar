import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"

// The app's vite.config.ts builds the TanStack Start server with Nitro;
// Storybook renders the design system and the calendar kit (no server
// functions), so it starts from React alone.
export default defineConfig({
  resolve: { tsconfigPaths: true },
  plugins: [react()],
})
